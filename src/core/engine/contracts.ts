import { z } from "zod";

import { AGENTS_BY_KEY } from "@/config/agents";

/**
 * Per-agent I/O contracts. The input schema is what the scheduler hands to an
 * agent task; the output schema is what the executor validates before anything
 * is written. A response that fails validation is a failed attempt, never a
 * partially applied artifact.
 */

export const taskInputSchema = z.object({
  run: z.object({
    id: z.string(),
    title: z.string(),
    projectKind: z.string(),
    brief: z.string(),
  }),
  task: z.object({
    key: z.string(),
    title: z.string(),
    instructions: z.string(),
  }),
  context: z.object({
    summary: z.string(),
    decisions: z.array(z.string()),
  }),
  dependencies: z.array(
    z.object({
      key: z.string(),
      agentKey: z.string(),
      agentName: z.string(),
      summary: z.string(),
      files: z.array(z.string()),
    }),
  ),
});

export type TaskInput = z.infer<typeof taskInputSchema>;

const outputFile = z.object({
  path: z.string().min(1),
  content: z.string(),
  language: z.string().optional(),
});

export const baseTaskOutputSchema = z.object({
  summary: z.string().min(1),
  files: z.array(outputFile).default([]),
  handoff: z
    .object({
      notes: z.array(z.string()).default([]),
      risks: z.array(z.string()).default([]),
    })
    .default({ notes: [], risks: [] }),
  acceptance: z
    .array(
      z.object({
        criterion: z.string(),
        met: z.boolean(),
        evidence: z.string(),
      }),
    )
    .default([]),
});

type Contract = {
  /** Extra structured fields this agent must return, on top of the base output. */
  shape: z.ZodRawShape;
  /** JSON sketch shown to the model so the extra fields are unambiguous. */
  contract: string;
  /** Agents that produce source files must return at least one. */
  requiresFiles: boolean;
};

const CONTRACTS: Record<string, Contract> = {
  strategist: {
    shape: {
      brief: z.object({
        audience: z.string().min(1),
        jobToBeDone: z.string().min(1),
        nonGoals: z.array(z.string()).default([]),
        successCriteria: z.array(z.string()).min(1),
      }),
    },
    contract: `"brief": { "audience": "…", "jobToBeDone": "…", "nonGoals": ["…"], "successCriteria": ["…"] }`,
    requiresFiles: true,
  },
  "user-researcher": {
    shape: {
      segments: z
        .array(
          z.object({
            name: z.string(),
            trigger: z.string(),
            objections: z.array(z.string()).default([]),
          }),
        )
        .default([]),
    },
    contract: `"segments": [{ "name": "…", "trigger": "…", "objections": ["…"] }]`,
    requiresFiles: true,
  },
  "system-architect": {
    shape: {
      stack: z.array(z.string()).default([]),
      routes: z.array(z.object({ path: z.string(), purpose: z.string() })).default([]),
      entities: z.array(z.object({ name: z.string(), fields: z.array(z.string()) })).default([]),
    },
    contract: `"stack": ["…"], "routes": [{ "path": "/…", "purpose": "…" }], "entities": [{ "name": "…", "fields": ["…"] }]`,
    requiresFiles: true,
  },
  "ui-designer": {
    shape: {
      screens: z
        .array(
          z.object({
            name: z.string(),
            primaryAction: z.string(),
            states: z.array(z.string()).default([]),
          }),
        )
        .default([]),
    },
    contract: `"screens": [{ "name": "…", "primaryAction": "…", "states": ["loading", "empty", "error", "success"] }]`,
    requiresFiles: true,
  },
  "frontend-engineer": {
    shape: { routesBuilt: z.array(z.string()).default([]) },
    contract: `"routesBuilt": ["/…"]`,
    requiresFiles: true,
  },
  "backend-engineer": {
    shape: {
      endpoints: z.array(z.object({ method: z.string(), path: z.string(), purpose: z.string() })).default([]),
    },
    contract: `"endpoints": [{ "method": "GET", "path": "/api/…", "purpose": "…" }]`,
    requiresFiles: true,
  },
  "data-engineer": {
    shape: {
      tables: z.array(z.object({ name: z.string(), columns: z.array(z.string()) })).default([]),
    },
    contract: `"tables": [{ "name": "…", "columns": ["…"] }]`,
    requiresFiles: true,
  },
  "integration-engineer": {
    shape: {
      modelCalls: z.array(z.object({ purpose: z.string(), model: z.string(), timeoutMs: z.number() })).default([]),
    },
    contract: `"modelCalls": [{ "purpose": "…", "model": "…", "timeoutMs": 30000 }]`,
    requiresFiles: true,
  },
  "auth-engineer": {
    shape: {
      roles: z.array(z.string()).default([]),
      protectedRoutes: z.array(z.object({ path: z.string(), role: z.string() })).default([]),
    },
    contract: `"roles": ["…"], "protectedRoutes": [{ "path": "/…", "role": "…" }]`,
    requiresFiles: true,
  },
  copywriter: {
    shape: {
      pieces: z
        .array(
          z.object({
            placement: z.string(),
            headline: z.string(),
            body: z.string(),
            cta: z.string(),
          }),
        )
        .default([]),
    },
    contract: `"pieces": [{ "placement": "home hero", "headline": "…", "body": "…", "cta": "…" }]`,
    requiresFiles: true,
  },
  "seo-specialist": {
    shape: {
      pages: z.array(z.object({ path: z.string(), title: z.string(), description: z.string() })).default([]),
    },
    contract: `"pages": [{ "path": "/…", "title": "…", "description": "…" }]`,
    requiresFiles: true,
  },
  "qa-engineer": {
    shape: {
      tests: z
        .array(z.object({ name: z.string(), protects: z.string(), status: z.string() }))
        .default([]),
    },
    contract: `"tests": [{ "name": "…", "protects": "…", "status": "written" }]`,
    requiresFiles: true,
  },
  "security-reviewer": {
    shape: {
      findings: z
        .array(
          z.object({
            path: z.string(),
            risk: z.string(),
            severity: z.string(),
            fix: z.string(),
          }),
        )
        .default([]),
      blockers: z.array(z.string()).default([]),
    },
    contract: `"findings": [{ "path": "…", "risk": "…", "severity": "low|medium|high", "fix": "…" }], "blockers": ["…"]`,
    requiresFiles: true,
  },
  "performance-engineer": {
    shape: {
      budget: z.object({ loadMs: z.number(), bundleKb: z.number() }).optional(),
      risks: z.array(z.object({ source: z.string(), cost: z.string(), fix: z.string() })).default([]),
    },
    contract: `"budget": { "loadMs": 2000, "bundleKb": 200 }, "risks": [{ "source": "…", "cost": "…", "fix": "…" }]`,
    requiresFiles: true,
  },
  "devops-engineer": {
    shape: {
      pipeline: z.array(z.string()).default([]),
      envVars: z.array(z.string()).default([]),
    },
    contract: `"pipeline": ["…"], "envVars": ["…"]`,
    requiresFiles: true,
  },
  "review-repair": {
    shape: {
      verdict: z.enum(["releasable", "blocked"]),
      unmet: z
        .array(z.object({ taskKey: z.string(), criterion: z.string(), action: z.string() }))
        .default([]),
    },
    contract: `"verdict": "releasable" | "blocked", "unmet": [{ "taskKey": "…", "criterion": "…", "action": "…" }]`,
    requiresFiles: true,
  },
};

for (const key of Object.keys(CONTRACTS)) {
  if (!AGENTS_BY_KEY.has(key)) throw new Error(`Contract defined for unknown agent: ${key}`);
}

export type AgentContract = {
  inputSchema: typeof taskInputSchema;
  outputSchema: z.ZodTypeAny;
  contract: string;
  requiresFiles: boolean;
  acceptanceCriteria: string[];
  fileScope: string[];
};

export function agentContract(agentKey: string): AgentContract {
  const entry = CONTRACTS[agentKey];
  const agent = AGENTS_BY_KEY.get(agentKey);
  if (!entry || !agent) {
    throw new Error(`No contract for agent: ${agentKey}`);
  }

  let outputSchema: z.ZodTypeAny = baseTaskOutputSchema.extend(entry.shape);
  if (entry.requiresFiles) {
    outputSchema = (outputSchema as z.ZodObject<z.ZodRawShape>)
      .refine(
        (value) => Array.isArray((value as { files?: unknown[] }).files) && (value as { files: unknown[] }).files.length > 0,
        { message: "Agent must return at least one file", path: ["files"] },
      );
  }

  return {
    inputSchema: taskInputSchema,
    outputSchema,
    contract: entry.contract,
    requiresFiles: entry.requiresFiles,
    acceptanceCriteria: agent.acceptanceCriteria,
    fileScope: agent.fileScope,
  };
}

export const CONTRACT_KEYS = Object.keys(CONTRACTS);

/** Shape of the JSON the executor asks every agent to return. */
export const OUTPUT_CONTRACT_TEXT = [
  'Return exactly one JSON object and nothing else — no markdown fences, no commentary.',
  "Required on every response:",
  '"summary": a short paragraph on what you produced,',
  '"files": [{ "path": "relative/path", "content": "complete file contents", "language": "ts" }],',
  '"handoff": { "notes": ["…"], "risks": ["…"] },',
  '"acceptance": [{ "criterion": "…", "met": true, "evidence": "…" }].',
  "Rules: every file you return is complete — never a diff, an ellipsis or a placeholder;",
  "keep the whole reply compact: aim for files under about 120 lines and split work into several files",
  "rather than one huge one, because the reply is cut off when it runs past the token budget;",
  "write only inside your file scope, and put anything else in handoff.notes as a proposed patch;",
  "answer every one of your acceptance criteria in the acceptance array with evidence.",
].join("\n");
