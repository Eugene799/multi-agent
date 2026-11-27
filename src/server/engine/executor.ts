import { AGENTS_BY_KEY } from "@/config/agents";
import { resolveAgentModel } from "@/config/settings";
import { agentContract, OUTPUT_CONTRACT_TEXT, type TaskInput } from "@/core/engine/contracts";
import { decideWrite, normalizePath } from "@/core/engine/ownership";
import { getProvider } from "@/core/providers/registry";
import type { CompletionResult } from "@/core/providers/types";
import {
  ProviderRequestError,
  type CompletionRequest,
  type ModelProvider,
} from "@/core/providers/types";
import type { TaskOutput } from "@/core/types";
import { readSettings } from "@/server/repositories/settings";
import { recordProviderCall } from "@/server/repositories/provider-calls";
import {
  appendEvent,
  checksum,
  claimFile,
  listArtifactMeta,
  listClaims,
  listTaskRecords,
  mergeRunContext,
  proposePatch,
  setRunAgentStatus,
  setTaskAssignment,
  writeArtifact,
  getRunContext,
  getRunSummaryRow,
} from "@/server/repositories/tasks";

/**
 * Runs one task end to end: builds the prompt from the agent's contract and the
 * shared run context, calls the configured model, validates the JSON against the
 * agent's output schema, then writes files under ownership rules. Anything that
 * goes wrong throws — the scheduler turns that into a retry or a failed task.
 */

const FIRST_ATTEMPT_TOKENS = 6000;
const EXPANDED_TOKENS = 32000;

/**
 * Reasoning models spend part of max_tokens thinking before they write the
 * answer. When a call comes back empty or cut off, try once more with a larger
 * budget; a reply still truncated after that is reported as such, never parsed
 * as if it were complete.
 */
export async function completeWithBudget(
  provider: ModelProvider,
  request: CompletionRequest,
): Promise<CompletionResult> {
  let first: CompletionResult | null = null;
  try {
    first = await provider.complete(request);
    if (first.finishReason !== "length") return first;
  } catch (error) {
    const sizing =
      error instanceof ProviderRequestError && error.code === "invalid_response";
    if (!sizing) throw error;
  }

  const expanded = await provider.complete({ ...request, maxTokens: EXPANDED_TOKENS });
  if (expanded.finishReason === "length") {
    throw new ProviderRequestError({
      provider: provider.id,
      code: "invalid_response",
      message: `Reply hit the ${EXPANDED_TOKENS}-token budget and was cut off. Narrow the task or raise the budget.`,
      latencyMs: expanded.latencyMs,
      httpStatus: expanded.httpStatus,
    });
  }
  return expanded;
}

/**
 * Models sometimes echo a schema example or a second revision after the answer,
 * so a first-brace-to-last-brace slice spans several objects and never parses.
 * Collect every balanced top-level object instead and let the caller keep the
 * one that satisfies its contract.
 */
export function extractJsonObjects(text: string): unknown[] {
  const body = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const candidates: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }
    if (char === "}") {
      if (depth === 0) continue;
      depth -= 1;
      if (depth === 0 && start !== -1) {
        candidates.push(body.slice(start, i + 1));
        start = -1;
      }
    }
  }

  const parsed: unknown[] = [];
  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      parsed.push(JSON.parse(candidate));
    } catch (error) {
      lastError = error;
    }
  }

  if (parsed.length === 0) {
    if (lastError) {
      throw new Error(
        `Model response was not valid JSON: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      );
    }
    if (depth > 0) {
      throw new Error("Model response was not valid JSON: the object was cut off before it closed");
    }
    throw new Error("Model response contained no JSON object");
  }
  return parsed;
}

export function extractJsonObject(text: string): unknown {
  const candidates = extractJsonObjects(text);
  return candidates[candidates.length - 1];
}

export function buildMessages(agentKey: string, input: TaskInput): { system: string; user: string } {
  const agent = AGENTS_BY_KEY.get(agentKey);
  if (!agent) throw new Error(`Unknown agent: ${agentKey}`);
  const contract = agentContract(agentKey);

  const system = [
    agent.systemPrompt,
    "",
    OUTPUT_CONTRACT_TEXT,
    "",
    "Your response must also carry these fields:",
    contract.contract,
    "",
    `Acceptance criteria you must answer in "acceptance":`,
    ...agent.acceptanceCriteria.map((criterion) => `- ${criterion}`),
    `Files you may write (glob): ${agent.fileScope.join(", ")}.`,
  ].join("\n");

  const dependencyBlock =
    input.dependencies.length === 0
      ? "No earlier tasks — you are starting the run."
      : input.dependencies
          .map(
            (dep) =>
              `- ${dep.agentName} (${dep.agentKey}) finished. Files: ${
                dep.files.length > 0 ? dep.files.join(", ") : "none"
              }\n  Summary: ${dep.summary.slice(0, 600)}`,
          )
          .join("\n");

  const user = [
    `PROJECT: ${input.run.title} (${input.run.projectKind})`,
    "",
    `BRIEF FROM THE USER:\n${input.run.brief}`,
    "",
    `SHARED CONTEXT:\n${input.context.summary || "(empty so far)"}`,
    input.context.decisions.length > 0
      ? `\nDECISIONS:\n${input.context.decisions.map((entry) => `- ${entry}`).join("\n")}`
      : "",
    "",
    `YOUR TASK: ${input.task.title}`,
    input.task.instructions,
    "",
    `COMPLETED DEPENDENCIES:\n${dependencyBlock}`,
  ].join("\n");

  return { system, user };
}

export async function executeTask(
  runId: string,
  taskKey: string,
  signal: AbortSignal,
): Promise<TaskOutput> {
  const records = await listTaskRecords(runId);
  const task = records.find((entry) => entry.taskKey === taskKey);
  if (!task) throw new Error(`Task ${taskKey} does not exist on run ${runId}`);

  const run = await getRunSummaryRow(runId);
  if (!run) throw new Error(`Run ${runId} does not exist`);

  const agent = AGENTS_BY_KEY.get(task.agentKey);
  if (!agent) throw new Error(`Agent ${task.agentKey} is not in the roster`);

  const { value: settings } = await readSettings("models");
  const resolved = resolveAgentModel(settings, agent);

  const provider = getProvider(resolved.provider);
  if (!provider) throw new Error(`No adapter is wired for provider "${resolved.provider}"`);
  if (!provider.isConfigured()) throw new Error(`Provider "${resolved.provider}" has no API key`);

  await setTaskAssignment(runId, taskKey, resolved.provider, resolved.model);
  await setRunAgentStatus(runId, task.agentKey, "running", resolved.provider, resolved.model);
  await appendEvent(runId, "info", `${agent.role} · ${agent.name} started on ${resolved.model}`, task.agentKey);

  const context = await getRunContext(runId);
  const dependencies = task.dependsOn
    .map((key) => records.find((entry) => entry.taskKey === key))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .map((entry) => ({
      key: entry.taskKey,
      agentKey: entry.agentKey,
      agentName: entry.agentName,
      summary: entry.output?.summary ?? "(no summary)",
      files: (entry.output?.files ?? []).map((file) => file.path),
    }));

  const input: TaskInput = {
    run: {
      id: runId,
      title: run.title,
      projectKind: run.projectKind,
      brief: run.prompt,
    },
    task: { key: taskKey, title: task.title, instructions: task.instructions },
    context: { summary: context?.summary ?? "", decisions: context?.decisions ?? [] },
    dependencies,
  };

  const messages = buildMessages(task.agentKey, input);
  const contract = agentContract(task.agentKey);

  if (signal.aborted) throw new Error("Task cancelled before the model call");

  let result: CompletionResult;
  try {
    result = await completeWithBudget(provider, {
      model: resolved.model,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature: 0.2,
      maxTokens: FIRST_ATTEMPT_TOKENS,
      timeoutMs: task.timeoutMs,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordProviderCall({
      runId,
      agentKey: task.agentKey,
      provider: resolved.provider,
      model: resolved.model,
      endpoint: "/v1/chat/completions",
      purpose: "agent_task",
      ok: false,
      latencyMs: 0,
      errorText: message,
    });
    await appendEvent(runId, "error", `${agent.role} call failed: ${message}`, task.agentKey);
    throw error;
  }

  await recordProviderCall({
    runId,
    agentKey: task.agentKey,
    provider: resolved.provider,
    model: resolved.model,
    endpoint: "/v1/chat/completions",
    purpose: "agent_task",
    ok: true,
    httpStatus: result.httpStatus,
    latencyMs: result.latencyMs,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    totalTokens: result.totalTokens,
    requestId: result.requestId,
    finishReason: result.finishReason,
    responseText: result.text.slice(0, 4000),
  });

  const candidates = extractJsonObjects(result.text);
  let parsed: ReturnType<typeof contract.outputSchema.safeParse> | null = null;
  for (const candidate of candidates) {
    const attempt = contract.outputSchema.safeParse(candidate);
    if (attempt.success) {
      parsed = attempt;
      break;
    }
    parsed = attempt;
  }
  if (!parsed || !parsed.success) {
    const detail = (parsed?.error.issues ?? [])
      .slice(0, 4)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    await appendEvent(runId, "error", `${agent.role} returned output that failed its schema: ${detail}`, task.agentKey);
    throw new Error(`Output failed the ${task.agentKey} schema: ${detail}`);
  }

  const output = parsed.data as TaskOutput;

  const claims = await listClaims(runId);
  const existing = await listArtifactMeta(runId);
  let written = 0;
  let proposed = 0;

  for (const file of output.files.slice(0, 12)) {
    const path = normalizePath(file.path);
    const decision = decideWrite({
      path,
      agentKey: task.agentKey,
      taskKey,
      scope: agent.fileScope,
      content: file.content,
      claims,
      artifacts: existing,
      checksum,
    });

    if (decision.kind === "write") {
      if (decision.claim) await claimFile(runId, path, task.agentKey, taskKey);
      await writeArtifact({
        runId,
        path,
        agentKey: task.agentKey,
        taskKey,
        content: file.content,
        language: file.language,
      });
      written += 1;
    } else {
      await proposePatch({
        runId,
        path,
        agentKey: task.agentKey,
        taskKey,
        reason: decision.reason,
        content: file.content,
      });
      proposed += 1;
    }
  }

  await mergeRunContext(runId, {
    summary: `${agent.role} (${agent.name}): ${output.summary}`,
    decisions: output.handoff.notes.slice(0, 4),
  });

  await setRunAgentStatus(runId, task.agentKey, "complete", resolved.provider, resolved.model);
  await appendEvent(
    runId,
    "success",
    `${agent.role} finished in ${Math.round(result.latencyMs)} ms — ${written} file(s) written${
      proposed > 0 ? `, ${proposed} patch(es) proposed` : ""
    }`,
    task.agentKey,
  );

  return output;
}
