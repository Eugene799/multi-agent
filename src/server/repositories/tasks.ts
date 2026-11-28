import { createHash } from "node:crypto";

import { and, asc, desc, eq, sql } from "drizzle-orm";

import { AGENTS_BY_KEY } from "@/config/agents";
import type { Phase } from "@/config/app";
import type {
  FileClaimRecord,
  PatchRecord,
  PatchStatus,
  RunContextRecord,
  TaskOutput,
  TaskRecord,
  TaskStatus,
} from "@/core/types";
import { getDb } from "@/db/client";
import {
  artifacts,
  fileClaims,
  filePatches,
  runContext,
  runEvents,
  runAgents,
  runTasks,
  runs,
  type FileClaimRow,
  type FilePatchRow,
  type RunContextRow,
  type RunTaskRow,
} from "@/db/schema";
import type { QueueTaskState, TaskSpec } from "@/core/engine/graph";

export function checksum(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 32);
}

function toTaskRecord(row: RunTaskRow): TaskRecord {
  const agent = AGENTS_BY_KEY.get(row.agentKey);
  const duration =
    row.startedAt && row.finishedAt
      ? row.finishedAt.getTime() - row.startedAt.getTime()
      : null;
  return {
    id: row.id,
    runId: row.runId,
    taskKey: row.taskKey,
    agentKey: row.agentKey,
    agentName: agent?.name ?? row.agentKey,
    agentRole: agent?.role ?? row.agentKey,
    title: row.title,
    instructions: row.instructions,
    status: row.status as TaskStatus,
    priority: row.priority,
    phase: row.phase as Phase,
    dependsOn: row.dependsOn ?? [],
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    timeoutMs: row.timeoutMs,
    provider: row.provider,
    model: row.model,
    output: (row.output as TaskOutput | null) ?? null,
    error: row.error,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    durationMs: duration,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toContextRecord(row: RunContextRow): RunContextRecord {
  return {
    runId: row.runId,
    brief: row.brief,
    summary: row.summary,
    decisions: row.decisions ?? [],
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toClaimRecord(row: FileClaimRow): FileClaimRecord {
  return {
    id: row.id,
    path: row.path,
    agentKey: row.agentKey,
    taskKey: row.taskKey,
    claimedAt: row.claimedAt.toISOString(),
  };
}

function toPatchRecord(row: FilePatchRow): PatchRecord {
  return {
    id: row.id,
    runId: row.runId,
    path: row.path,
    agentKey: row.agentKey,
    taskKey: row.taskKey,
    status: row.status as PatchStatus,
    reason: row.reason,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Creates the task rows and the shared context row once per run. */
export async function ensureTaskGraph(
  runId: string,
  specs: TaskSpec[],
  concurrency: number,
): Promise<void> {
  const db = getDb();
  if (specs.length > 0) {
    await db
      .insert(runTasks)
      .values(
        specs.map((spec) => ({
          runId,
          taskKey: spec.taskKey,
          agentKey: spec.agentKey,
          title: spec.title,
          instructions: spec.instructions,
          priority: spec.priority,
          phase: spec.phase,
          dependsOn: spec.dependsOn,
          timeoutMs: spec.timeoutMs,
          maxAttempts: spec.maxAttempts,
        })),
      )
      .onConflictDoNothing({ target: [runTasks.runId, runTasks.taskKey] });
  }

  await db
    .insert(runContext)
    .values({ runId, brief: "", summary: "", decisions: [] })
    .onConflictDoNothing({ target: runContext.runId });

  await db
    .update(runs)
    .set({ concurrency: Math.min(Math.max(concurrency, 1), 16), updatedAt: new Date() })
    .where(eq(runs.id, runId));
}

export async function listTaskRecords(runId: string): Promise<TaskRecord[]> {
  const rows = await getDb()
    .select()
    .from(runTasks)
    .where(eq(runTasks.runId, runId))
    .orderBy(asc(runTasks.createdAt), desc(runTasks.priority));
  return rows.map(toTaskRecord);
}

export async function loadQueue(runId: string): Promise<QueueTaskState[]> {
  const rows = await getDb()
    .select({
      taskKey: runTasks.taskKey,
      status: runTasks.status,
      dependsOn: runTasks.dependsOn,
      priority: runTasks.priority,
      attempts: runTasks.attempts,
      maxAttempts: runTasks.maxAttempts,
    })
    .from(runTasks)
    .where(eq(runTasks.runId, runId));
  return rows.map((row) => ({
    taskKey: row.taskKey,
    status: row.status as TaskStatus,
    dependsOn: row.dependsOn ?? [],
    priority: row.priority,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
  }));
}

export type ClaimedTask = { taskKey: string; attempt: number; maxAttempts: number };

/**
 * Atomically takes one pending task for this worker. The subselect locks the row
 * and skips anything another worker already holds, so two executions of the same
 * run can never grab the same task.
 */
export async function claimTask(
  runId: string,
  taskKey: string,
  leaseMs: number,
): Promise<ClaimedTask | null> {
  const result = await getDb().execute(sql`
    update run_tasks set
      status = 'running',
      attempts = attempts + 1,
      lease_until = now() + ${`${leaseMs} milliseconds`}::interval,
      started_at = coalesce(started_at, now()),
      updated_at = now()
    where id = (
      select t.id from run_tasks t
      join runs r on r.id = t.run_id
      where t.run_id = ${runId}
        and t.task_key = ${taskKey}
        and t.status = 'pending'
        and r.status = 'running'
      for update of t skip locked
    )
    returning task_key, attempts, max_attempts
  `);
  const row = (result.rows as Array<{ task_key: string; attempts: number; max_attempts: number }>)[0];
  if (!row) return null;
  return { taskKey: row.task_key, attempt: row.attempts, maxAttempts: row.max_attempts };
}

export async function setTaskAssignment(
  runId: string,
  taskKey: string,
  provider: string,
  model: string,
): Promise<void> {
  await getDb()
    .update(runTasks)
    .set({ provider, model, updatedAt: new Date() })
    .where(and(eq(runTasks.runId, runId), eq(runTasks.taskKey, taskKey)));
}

export async function completeTask(
  runId: string,
  taskKey: string,
  output: TaskOutput,
): Promise<void> {
  await getDb()
    .update(runTasks)
    .set({
      status: "done",
      output: output as unknown as Record<string, unknown>,
      error: null,
      leaseUntil: null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(runTasks.runId, runId), eq(runTasks.taskKey, taskKey)));

  await unblockReadyDependents(runId);
}

/**
 * Wakes tasks that were blocked by a failure which has since been retried or
 * fixed. A blocked task becomes pending again once none of its dependencies is
 * still failed or blocked — the same rule the scheduler applies when it starts.
 */
export async function unblockReadyDependents(runId: string): Promise<number> {
  const result = await getDb().execute(sql`
    update run_tasks t set status = 'pending', updated_at = now()
    where t.run_id = ${runId}
      and t.status = 'blocked'
      and not exists (
        select 1 from run_tasks d
        where d.run_id = t.run_id
          and d.task_key in (select jsonb_array_elements_text(t.depends_on))
          and d.status in ('failed', 'blocked')
      )
  `);
  return result.rowCount ?? 0;
}

/** A failed attempt either goes back to pending for a retry or blocks the run. */export async function failTask(
  runId: string,
  taskKey: string,
  error: string,
  willRetry: boolean,
): Promise<void> {
  await getDb()
    .update(runTasks)
    .set({
      status: willRetry ? "pending" : "failed",
      error: error.slice(0, 2000),
      leaseUntil: null,
      finishedAt: willRetry ? null : new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(runTasks.runId, runId), eq(runTasks.taskKey, taskKey)));

  if (!willRetry) await blockDependents(runId, taskKey);
}

export async function blockDependents(runId: string, taskKey: string): Promise<void> {
  await getDb().execute(sql`
    update run_tasks set status = 'blocked', updated_at = now()
    where run_id = ${runId} and status = 'pending' and depends_on ? ${taskKey}
  `);
}

/** Releases tasks whose worker died mid-flight, so a resume can pick them up. */
export async function recoverStaleTasks(runId: string): Promise<number> {
  const result = await getDb().execute(sql`
    update run_tasks set status = 'pending', lease_until = null, updated_at = now()
    where run_id = ${runId} and status = 'running' and (lease_until is null or lease_until < now())
  `);
  return result.rowCount ?? 0;
}

export async function retryTask(runId: string, taskKey: string): Promise<void> {
  const db = getDb();
  await db
    .update(runTasks)
    .set({ status: "pending", error: null, leaseUntil: null, finishedAt: null, updatedAt: new Date() })
    .where(and(eq(runTasks.runId, runId), eq(runTasks.taskKey, taskKey)));

  await unblockReadyDependents(runId);
}

export async function getRunContext(runId: string): Promise<RunContextRecord | null> {
  const [row] = await getDb().select().from(runContext).where(eq(runContext.runId, runId)).limit(1);
  return row ? toContextRecord(row) : null;
}

export async function mergeRunContext(
  runId: string,
  update: { brief?: string; summary?: string; decisions?: string[] },
): Promise<RunContextRecord> {
  const db = getDb();
  const existing = await getRunContext(runId);
  const decisions = [...(existing?.decisions ?? []), ...(update.decisions ?? [])]
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(-40);
  const summary = update.summary
    ? `${existing?.summary ? `${existing.summary}\n` : ""}${update.summary}`.trim().slice(-6000)
    : existing?.summary ?? "";
  const brief = update.brief ?? existing?.brief ?? "";

  if (!existing) {
    await db.insert(runContext).values({ runId, brief, summary, decisions });
  } else {
    await db
      .update(runContext)
      .set({ brief, summary, decisions, updatedAt: new Date() })
      .where(eq(runContext.runId, runId));
  }
  const next = await getRunContext(runId);
  if (!next) throw new Error("Run context disappeared after write");
  return next;
}

export async function listClaims(runId: string): Promise<FileClaimRecord[]> {
  const rows = await getDb()
    .select()
    .from(fileClaims)
    .where(eq(fileClaims.runId, runId))
    .orderBy(asc(fileClaims.claimedAt));
  return rows.map(toClaimRecord);
}

export async function listPatches(runId: string): Promise<PatchRecord[]> {
  const rows = await getDb()
    .select()
    .from(filePatches)
    .where(eq(filePatches.runId, runId))
    .orderBy(desc(filePatches.createdAt));
  return rows.map(toPatchRecord);
}

export async function claimFile(
  runId: string,
  path: string,
  agentKey: string,
  taskKey: string,
): Promise<void> {
  await getDb()
    .insert(fileClaims)
    .values({ runId, path, agentKey, taskKey })
    .onConflictDoNothing({ target: [fileClaims.runId, fileClaims.path] });
}

export async function writeArtifact(input: {
  runId: string;
  path: string;
  agentKey: string;
  taskKey: string;
  content: string;
  language?: string;
}): Promise<void> {
  const hash = checksum(input.content);
  await getDb()
    .insert(artifacts)
    .values({
      runId: input.runId,
      path: input.path,
      kind: "source",
      bytes: Buffer.byteLength(input.content, "utf8"),
      agentKey: input.agentKey,
      taskKey: input.taskKey,
      language: input.language ?? null,
      checksum: hash,
      content: input.content,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [artifacts.runId, artifacts.path],
      set: {
        bytes: Buffer.byteLength(input.content, "utf8"),
        agentKey: input.agentKey,
        taskKey: input.taskKey,
        language: input.language ?? null,
        checksum: hash,
        content: input.content,
        updatedAt: new Date(),
      },
    });
}

export async function proposePatch(input: {
  runId: string;
  path: string;
  agentKey: string;
  taskKey: string;
  reason: string;
  content: string;
}): Promise<void> {
  await getDb().insert(filePatches).values({ ...input });
}

export async function decidePatch(
  runId: string,
  patchId: string,
  decision: "applied" | "rejected",
): Promise<PatchRecord | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(filePatches)
    .where(and(eq(filePatches.runId, runId), eq(filePatches.id, patchId)))
    .limit(1);
  if (!row) return null;
  if (row.status !== "proposed") return toPatchRecord(row);

  if (decision === "applied") {
    await claimFile(runId, row.path, row.agentKey, row.taskKey);
    await writeArtifact({
      runId,
      path: row.path,
      agentKey: row.agentKey,
      taskKey: row.taskKey,
      content: row.content,
    });
  }

  const [updated] = await db
    .update(filePatches)
    .set({ status: decision })
    .where(eq(filePatches.id, row.id))
    .returning();
  return updated ? toPatchRecord(updated) : null;
}

export async function appendEvent(
  runId: string,
  level: "info" | "warn" | "error" | "success",
  message: string,
  source = "orchestrator",
): Promise<void> {
  await getDb().insert(runEvents).values({ runId, level, message, source });
}

export async function isRunCancelled(runId: string): Promise<boolean> {
  const [row] = await getDb().select({ status: runs.status }).from(runs).where(eq(runs.id, runId)).limit(1);
  return row?.status === "cancelled";
}

export async function setRunStatus(
  runId: string,
  status: "planned" | "running" | "complete" | "failed" | "cancelled",
): Promise<void> {
  await getDb()
    .update(runs)
    .set({ status, updatedAt: new Date() })
    .where(eq(runs.id, runId));
}

/**
 * Take the execution lease for a run. Returns false when another worker holds it,
 * which is what keeps two drains from claiming the same tasks and calling the
 * provider twice. The lease expires on its own if the worker dies mid-run.
 */
export async function claimRunExecution(runId: string, leaseMs: number): Promise<boolean> {
  const result = await getDb().execute(sql`
    update runs set
      status = 'running',
      started_at = coalesce(started_at, now()),
      finished_at = null,
      execution_lease_until = now() + ${`${leaseMs} milliseconds`}::interval,
      updated_at = now()
    where id = ${runId}
      and status <> 'cancelled'
      and (execution_lease_until is null or execution_lease_until < now())
    returning id
  `);
  return (result.rows as Array<{ id: string }>).length > 0;
}

/** Push the lease forward while a long drain is still making progress. */
export async function renewRunLease(runId: string, leaseMs: number): Promise<void> {
  await getDb().execute(sql`
    update runs set execution_lease_until = now() + ${`${leaseMs} milliseconds`}::interval
    where id = ${runId} and status = 'running'
  `);
}

/** Drop the lease so a later retry or resume can take it immediately. */
export async function releaseRunLease(runId: string): Promise<void> {
  await getDb().execute(sql`
    update runs set execution_lease_until = null where id = ${runId}
  `);
}

export async function markRunStarted(runId: string): Promise<void> {
  await getDb().execute(sql`
    update runs set started_at = coalesce(started_at, now()), finished_at = null, updated_at = now()
    where id = ${runId}
  `);
}

export async function markRunFinished(runId: string): Promise<void> {
  await getDb()
    .update(runs)
    .set({ finishedAt: new Date(), updatedAt: new Date() })
    .where(eq(runs.id, runId));
}

export async function getRunSummaryRow(runId: string) {
  const [row] = await getDb().select().from(runs).where(eq(runs.id, runId)).limit(1);
  return row ?? null;
}

/** Path, owner and checksum only — what the ownership rules need. */
export async function listArtifactMeta(
  runId: string,
): Promise<Array<{ path: string; agentKey: string | null; checksum: string | null }>> {
  return getDb()
    .select({
      path: artifacts.path,
      agentKey: artifacts.agentKey,
      checksum: artifacts.checksum,
    })
    .from(artifacts)
    .where(eq(artifacts.runId, runId));
}

export async function setRunAgentStatus(
  runId: string,
  agentKey: string,
  status: "queued" | "running" | "complete" | "failed",
  provider?: string,
  model?: string,
): Promise<void> {
  await getDb()
    .update(runAgents)
    .set({
      status,
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
    })
    .where(and(eq(runAgents.runId, runId), eq(runAgents.agentKey, agentKey)));
}

/** The crew the planner selected for this run, in plan order. */
export async function listRunAgentKeys(runId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ agentKey: runAgents.agentKey })
    .from(runAgents)
    .where(eq(runAgents.runId, runId))
    .orderBy(asc(runAgents.position));
  return rows.map((row) => row.agentKey);
}
