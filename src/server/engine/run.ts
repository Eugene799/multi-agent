import { AGENTS_BY_KEY } from "@/config/agents";
import { assertAcyclic, buildTaskSpecs, type GraphAgent } from "@/core/engine/graph";
import { drainQueue } from "@/core/engine/scheduler";
import type { TaskOutput } from "@/core/types";
import {
  appendEvent,
  claimRunExecution,
  claimTask,
  completeTask,
  ensureTaskGraph,
  failTask,
  getRunSummaryRow,
  isRunCancelled,
  listRunAgentKeys,
  listTaskRecords,
  loadQueue,
  markRunFinished,
  recoverStaleTasks,
  releaseRunLease,
  renewRunLease,
  setRunStatus,
  unblockReadyDependents,
} from "@/server/repositories/tasks";

import { executeTask } from "./executor";

/**
 * Process-level view of executing runs. Only one drain per run per process; the
 * durable state (leases, task rows) is what makes a second process or a restart
 * safe, not this map.
 */
const activeRuns = new Map<string, AbortController>();

export function isRunActive(runId: string): boolean {
  return activeRuns.has(runId);
}

export function abortRun(runId: string): boolean {
  const controller = activeRuns.get(runId);
  if (!controller) return false;
  controller.abort();
  return true;
}

export function clampConcurrency(value: number | undefined, fallback = 4): number {
  if (!Number.isFinite(value)) return Math.min(Math.max(fallback, 1), 16);
  return Math.min(Math.max(Math.floor(value as number), 1), 16);
}

/** Builds (or rebuilds, idempotently) the durable task graph for a run. */
export async function materialiseTasks(runId: string, concurrency: number): Promise<number> {
  const run = await getRunSummaryRow(runId);
  if (!run) throw new Error("Run not found");

  const keys = await listRunAgentKeys(runId);
  const agents: GraphAgent[] = keys
    .map((key) => AGENTS_BY_KEY.get(key))
    .filter((agent): agent is NonNullable<typeof agent> => Boolean(agent))
    .map((agent) => ({
      key: agent.key,
      role: agent.role,
      description: agent.description,
      priority: agent.priority,
      phase: agent.phase,
      fileScope: agent.fileScope,
    }));

  if (agents.length === 0) throw new Error("This run has no selected agents to execute");

  const specs = buildTaskSpecs({ title: run.title, projectKind: run.projectKind }, agents);
  assertAcyclic(specs);
  await ensureTaskGraph(runId, specs, concurrency);
  return specs.length;
}

export type ExecutionSummary = {
  ok: boolean;
  error?: string;
  status?: "complete" | "failed" | "cancelled";
  started?: number;
  completed?: number;
  failedAttempts?: number;
};

export async function executeRun(
  runId: string,
  options: { concurrency?: number; resume?: boolean } = {},
): Promise<ExecutionSummary> {
  if (activeRuns.has(runId)) return { ok: false, error: "This run is already executing." };

  const run = await getRunSummaryRow(runId);
  if (!run) return { ok: false, error: "Run not found" };
  if (run.status === "cancelled") return { ok: false, error: "This run was cancelled." };

  const concurrency = clampConcurrency(options.concurrency ?? run.concurrency, run.concurrency);
  const controller = new AbortController();
  activeRuns.set(runId, controller);
  let renewTimer: ReturnType<typeof setInterval> | null = null;
  let claimed = false;

  try {
    const taskCount = await materialiseTasks(runId, concurrency);
    if (options.resume) {
      const recovered = await recoverStaleTasks(runId);
      if (recovered > 0) {
        await appendEvent(runId, "warn", `Recovered ${recovered} interrupted task(s) from a previous worker`);
      }
    }
    await unblockReadyDependents(runId);

    // A lease outlives the slowest task timeout, so a worker that dies mid-task
    // is recoverable on the next resume instead of holding the row forever.
    const taskRows = await listTaskRecords(runId);
    const leaseMs = Math.max(...taskRows.map((task) => task.timeoutMs), 120_000) + 60_000;

    // The claim is the real mutex: it survives an HMR reload or a second worker,
    // which the in-process map above cannot.
    if (!(await claimRunExecution(runId, leaseMs))) {
      await appendEvent(
        runId,
        "warn",
        "Execution lease is held by another worker; this start was skipped.",
      ).catch(() => {});
      return { ok: false, error: "This run is already executing." };
    }
    claimed = true;
    renewTimer = setInterval(
      () => {
        void renewRunLease(runId, leaseMs).catch(() => {});
      },
      Math.max(30_000, Math.floor(leaseMs / 3)),
    );

    await appendEvent(
      runId,
      "info",
      `Execution started: ${taskCount} task(s), ${concurrency} agent slot(s)`,
    );

    const result = await drainQueue({
      port: {
        loadQueue: () => loadQueue(runId),
        claim: (taskKey, leaseMs) => claimTask(runId, taskKey, leaseMs),
        succeed: (taskKey, output) => completeTask(runId, taskKey, output as TaskOutput),
        fail: (taskKey, error, willRetry) => failTask(runId, taskKey, error, willRetry),
        cancelled: () => isRunCancelled(runId),
      },
      concurrency,
      leaseMs,
      execute: (taskKey, signal) => executeTask(runId, taskKey, signal),
      signal: controller.signal,
      onEvent: (message) => appendEvent(runId, "info", message),
    });

    const tasks = await listTaskRecords(runId);
    const cancelled = result.stopped === "cancelled" || (await isRunCancelled(runId));
    const failedTasks = tasks.filter((task) => task.status === "failed" || task.status === "blocked");
    const outstanding = tasks.filter(
      (task) => task.status === "pending" || task.status === "running",
    );

    // A terminal status is only truthful once every task has settled. When tasks
    // are still pending or running (another worker, or a lease that has not
    // expired), leave the run status alone instead of declaring an outcome.
    if (!cancelled && outstanding.length > 0) {
      await appendEvent(
        runId,
        "warn",
        `Scheduler stopped with ${outstanding.length} task(s) outstanding: ${outstanding
          .map((task) => task.taskKey)
          .join(", ")}`,
      );
      return {
        ok: false,
        error: `${outstanding.length} task(s) are still outstanding; resume once their lease expires.`,
      };
    }

    const status =
      cancelled
        ? "cancelled"
        : failedTasks.length > 0 || outstanding.length > 0
          ? "failed"
          : "complete";

    await markRunFinished(runId);
    await setRunStatus(runId, status);
    await appendEvent(
      runId,
      status === "complete" ? "success" : status === "cancelled" ? "warn" : "error",
      status === "complete"
        ? `Run complete: ${result.completed} task(s) finished`
        : status === "cancelled"
          ? "Run cancelled"
          : `Run failed: ${failedTasks.length} task(s) did not finish (${failedTasks
              .map((task) => task.taskKey)
              .join(", ")})`,
    );

    return {
      ok: status === "complete",
      status,
      started: result.started,
      completed: result.completed,
      failedAttempts: result.failedAttempts,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await appendEvent(runId, "error", `Execution could not continue: ${message}`);
    await markRunFinished(runId);
    await setRunStatus(runId, "failed");
    return { ok: false, error: message };
  } finally {
    if (renewTimer) clearInterval(renewTimer);
    // Only drop the lease we took; a worker that lost the claim must not clear
    // the winner's lease.
    if (claimed) {
      await releaseRunLease(runId).catch(() => {});
    }
    activeRuns.delete(runId);
  }
}

/** Kicks a run off without holding the request open; the UI polls task state. */
export function startExecution(
  runId: string,
  options: { concurrency?: number; resume?: boolean } = {},
): boolean {
  if (activeRuns.has(runId)) return false;
  void executeRun(runId, options).catch((error) => {
    console.error("[engine] run crashed", runId, error);
  });
  return true;
}
