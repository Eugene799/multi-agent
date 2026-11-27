import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import type { Phase, ProjectKind } from "@/config/app";
import { AGENTS_BY_KEY } from "@/config/agents";
import { resolveAgentModel, type ResolvedAgentModel } from "@/config/settings";
import type {
  ArtifactRecord,
  ModelTier,
  RunAgentRecord,
  RunDetail,
  RunEventRecord,
  RunPlan,
  RunRecord,
  RunStats,
  RunStatus,
  TestResultRecord,
} from "@/core/types";
import { getDb } from "@/db/client";
import { getModelSettings } from "@/server/repositories/settings";
import {
  agents,
  artifacts,
  runAgents,
  runEvents,
  runs,
  testResults,
  type RunRow,
} from "@/db/schema";

function durationMs(row: RunRow): number | null {
  if (!row.startedAt || !row.finishedAt) return null;
  return Math.max(0, row.finishedAt.getTime() - row.startedAt.getTime());
}

function toRunRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    projectKind: row.projectKind as ProjectKind,
    status: row.status as RunStatus,
    agentCount: row.agentCount,
    plannerVersion: row.plannerVersion,
    concurrency: row.concurrency,
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    durationMs: durationMs(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function countRuns(): Promise<number> {
  const [row] = await getDb().select({ value: sql<number>`count(*)::int` }).from(runs);
  return row?.value ?? 0;
}

export async function listRuns(limit = 20): Promise<RunRecord[]> {
  const rows = await getDb()
    .select()
    .from(runs)
    .orderBy(desc(runs.createdAt))
    .limit(limit);
  return rows.map(toRunRecord);
}

export type RunFilter = {
  status?: RunStatus;
  projectKind?: ProjectKind;
  limit?: number;
  offset?: number;
};

/** History list with optional status/kind filter, newest first. */
export async function searchRuns(filter: RunFilter = {}): Promise<RunRecord[]> {
  const conditions = [];
  if (filter.status) conditions.push(eq(runs.status, filter.status));
  if (filter.projectKind) conditions.push(eq(runs.projectKind, filter.projectKind));

  const rows = await getDb()
    .select()
    .from(runs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(runs.createdAt))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0);

  return rows.map(toRunRecord);
}

export async function getRunStats(): Promise<RunStats> {
  const [counts] = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      planned: sql<number>`count(*) filter (where status = 'planned')::int`,
      running: sql<number>`count(*) filter (where status in ('queued','running'))::int`,
      complete: sql<number>`count(*) filter (where status = 'complete')::int`,
      failed: sql<number>`count(*) filter (where status = 'failed')::int`,
      cancelled: sql<number>`count(*) filter (where status = 'cancelled')::int`,
      avgDurationMs: sql<
        number | null
      >`avg(extract(epoch from (finished_at - started_at)) * 1000) filter (where finished_at is not null and started_at is not null)`,
    })
    .from(runs);

  const finished = (counts?.complete ?? 0) + (counts?.failed ?? 0);
  return {
    total: counts?.total ?? 0,
    planned: counts?.planned ?? 0,
    running: counts?.running ?? 0,
    complete: counts?.complete ?? 0,
    failed: counts?.failed ?? 0,
    cancelled: counts?.cancelled ?? 0,
    avgDurationMs:
      counts?.avgDurationMs === null || counts?.avgDurationMs === undefined
        ? null
        : Math.round(Number(counts.avgDurationMs)),
    successRate: finished === 0 ? null : Math.round(((counts?.complete ?? 0) / finished) * 100),
  };
}

export async function getRun(id: string): Promise<RunDetail | null> {
  const [run] = await getDb().select().from(runs).where(eq(runs.id, id)).limit(1);
  if (!run) return null;

  const rows = await getDb()
    .select({
      agentKey: runAgents.agentKey,
      position: runAgents.position,
      reason: runAgents.reason,
      status: runAgents.status,
      provider: runAgents.provider,
      model: runAgents.model,
      name: agents.name,
      role: agents.role,
      discipline: agents.discipline,
      phase: agents.phase,
      modelTier: agents.modelTier,
      description: agents.description,
      capabilities: agents.capabilities,
    })
    .from(runAgents)
    .innerJoin(agents, eq(agents.key, runAgents.agentKey))
    .where(eq(runAgents.runId, id))
    .orderBy(asc(runAgents.position));

  const planned: RunAgentRecord[] = rows.map((row) => ({
    agentKey: row.agentKey,
    name: row.name,
    role: row.role,
    discipline: row.discipline,
    phase: row.phase as Phase,
    modelTier: row.modelTier as ModelTier,
    description: row.description,
    capabilities: row.capabilities,
    position: row.position,
    reason: row.reason,
    status: row.status,
    provider: row.provider,
    model: row.model,
  }));

  return { ...toRunRecord(run), agents: planned };
}

/**
 * The model each agent will call, resolved from settings at plan time and
 * snapshotted onto the run so later settings edits do not rewrite history.
 */
async function resolvePlanModels(plan: RunPlan): Promise<Map<string, ResolvedAgentModel>> {
  const modelSettings = await getModelSettings();
  return new Map(
    plan.agents.map((agent) => {
      const definition = AGENTS_BY_KEY.get(agent.key);
      if (!definition) throw new Error(`Unknown agent key in plan: ${agent.key}`);
      return [agent.key, resolveAgentModel(modelSettings, definition)] as const;
    }),
  );
}

export type CreateRunInput = {
  prompt: string;
  projectKind: ProjectKind;
  maxAgents: number;
  plan: RunPlan;
};

/**
 * Persists a run and its agent ladder atomically. The roster must be seeded
 * first; a missing agent key fails the insert instead of silently dropping it.
 */
export async function createRun(input: CreateRunInput): Promise<RunDetail> {
  const db = getDb();
  const resolvedModels = await resolvePlanModels(input.plan);

  const runId = await db.transaction(async (tx) => {
    const [run] = await tx
      .insert(runs)
      .values({
        title: input.plan.title,
        prompt: input.prompt,
        projectKind: input.projectKind,
        status: "planned",
        agentCount: input.plan.agents.length,
        maxAgents: input.maxAgents,
        plannerVersion: input.plan.plannerVersion,
      })
      .returning({ id: runs.id });

    if (!run) throw new Error("Run insert returned no row");

    await tx.insert(runAgents).values(
      input.plan.agents.map((agent, index) => ({
        runId: run.id,
        agentKey: agent.key,
        position: index + 1,
        reason: agent.reason,
        status: "queued",
        provider: resolvedModels.get(agent.key)?.provider ?? null,
        model: resolvedModels.get(agent.key)?.model ?? null,
      })),
    );

    await tx.insert(runEvents).values({
      runId: run.id,
      level: "success",
      source: "planner",
      message: `Plan v1 accepted: ${input.plan.agents.length} agents across the build phases.`,
    });

    return run.id;
  });

  const detail = await getRun(runId);
  if (!detail) throw new Error(`Run ${runId} was created but could not be read back`);
  return detail;
}

export async function findRunAgent(runId: string, agentKey: string) {
  const [row] = await getDb()
    .select()
    .from(runAgents)
    .where(and(eq(runAgents.runId, runId), eq(runAgents.agentKey, agentKey)))
    .limit(1);
  return row ?? null;
}

export async function listRoster() {
  return getDb().select().from(agents).orderBy(asc(agents.discipline), asc(agents.name));
}

async function appendEvent(
  runId: string,
  level: RunEventRecord["level"],
  source: string,
  message: string,
) {
  await getDb().insert(runEvents).values({ runId, level, source, message });
}

export const CANCELLABLE: RunStatus[] = ["planned", "queued", "running"];
export const RETRYABLE: RunStatus[] = ["failed", "cancelled"];

export async function cancelRun(id: string): Promise<RunDetail | null> {
  const run = await getRun(id);
  if (!run) return null;
  if (!CANCELLABLE.includes(run.status)) return run;

  await getDb()
    .update(runs)
    .set({ status: "cancelled", finishedAt: new Date(), updatedAt: new Date() })
    .where(eq(runs.id, id));
  await getDb()
    .update(runAgents)
    .set({ status: "cancelled" })
    .where(and(eq(runAgents.runId, id), eq(runAgents.status, "queued")));
  await appendEvent(id, "warn", "operator", "Run cancelled by the operator before execution.");

  return getRun(id);
}

export async function retryRun(id: string): Promise<RunDetail | null> {
  const run = await getRun(id);
  if (!run) return null;
  if (!RETRYABLE.includes(run.status)) return run;

  await getDb()
    .update(runs)
    .set({ status: "planned", startedAt: null, finishedAt: null, updatedAt: new Date() })
    .where(eq(runs.id, id));
  await getDb()
    .update(runAgents)
    .set({ status: "queued" })
    .where(eq(runAgents.runId, id));
  await appendEvent(
    id,
    "info",
    "operator",
    `Retry queued. ${run.agents.length} agents reset to queued; the plan is unchanged.`,
  );

  return getRun(id);
}

export type RevisePlanInput = {
  prompt: string;
  projectKind: ProjectKind;
  maxAgents: number;
  plan: RunPlan;
};

/** Re-plans an existing run in place from an edited brief. */
export async function reviseRunPlan(id: string, input: RevisePlanInput): Promise<RunDetail | null> {
  const db = getDb();
  const existing = await getRun(id);
  if (!existing) return null;
  const resolvedModels = await resolvePlanModels(input.plan);

  await db.transaction(async (tx) => {
    await tx
      .update(runs)
      .set({
        title: input.plan.title,
        prompt: input.prompt,
        projectKind: input.projectKind,
        status: "planned",
        agentCount: input.plan.agents.length,
        maxAgents: input.maxAgents,
        plannerVersion: input.plan.plannerVersion,
        startedAt: null,
        finishedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(runs.id, id));

    await tx.delete(runAgents).where(eq(runAgents.runId, id));
    await tx.insert(runAgents).values(
      input.plan.agents.map((agent, index) => ({
        runId: id,
        agentKey: agent.key,
        position: index + 1,
        reason: agent.reason,
        status: "queued",
        provider: resolvedModels.get(agent.key)?.provider ?? null,
        model: resolvedModels.get(agent.key)?.model ?? null,
      })),
    );
    await tx.insert(runEvents).values({
      runId: id,
      level: "info",
      source: "planner",
      message: `Brief edited. Plan revised to ${input.plan.agents.length} agents; previous ladder replaced.`,
    });
  });

  return getRun(id);
}

export async function listRunEvents(runId: string, limit = 200): Promise<RunEventRecord[]> {
  const rows = await getDb()
    .select()
    .from(runEvents)
    .where(eq(runEvents.runId, runId))
    .orderBy(asc(runEvents.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    level: row.level as RunEventRecord["level"],
    source: row.source,
    message: row.message,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listArtifacts(runId: string): Promise<ArtifactRecord[]> {
  const rows = await getDb()
    .select()
    .from(artifacts)
    .where(eq(artifacts.runId, runId))
    .orderBy(asc(artifacts.path));

  return rows.map((row) => ({
    id: row.id,
    path: row.path,
    kind: row.kind,
    bytes: row.bytes,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listRecentArtifacts(limit = 8) {
  const rows = await getDb()
    .select({
      id: artifacts.id,
      path: artifacts.path,
      kind: artifacts.kind,
      bytes: artifacts.bytes,
      createdAt: artifacts.createdAt,
      runId: artifacts.runId,
      runTitle: runs.title,
    })
    .from(artifacts)
    .innerJoin(runs, eq(runs.id, artifacts.runId))
    .orderBy(desc(artifacts.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listTestsForRun(runId: string): Promise<TestResultRecord[]> {
  const rows = await getDb()
    .select()
    .from(testResults)
    .where(eq(testResults.runId, runId))
    .orderBy(asc(testResults.suite), asc(testResults.name));

  return rows.map((row) => ({
    id: row.id,
    runId: row.runId,
    suite: row.suite,
    name: row.name,
    status: row.status as TestResultRecord["status"],
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listRecentTests(limit = 100) {
  const rows = await getDb()
    .select({
      id: testResults.id,
      suite: testResults.suite,
      name: testResults.name,
      status: testResults.status,
      durationMs: testResults.durationMs,
      createdAt: testResults.createdAt,
      runId: testResults.runId,
      runTitle: runs.title,
    })
    .from(testResults)
    .innerJoin(runs, eq(runs.id, testResults.runId))
    .orderBy(desc(testResults.createdAt))
    .limit(limit);

  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/** Agent status mix per phase across the most recent runs. */export async function getAgentActivity(limitRuns = 5) {
  const recent = await getDb()
    .select({ id: runs.id })
    .from(runs)
    .orderBy(desc(runs.createdAt))
    .limit(limitRuns);

  const ids = recent.map((row) => row.id);
  if (ids.length === 0) return [];

  const rows = await getDb()
    .select({
      phase: agents.phase,
      status: runAgents.status,
      count: sql<number>`count(*)::int`,
    })
    .from(runAgents)
    .innerJoin(agents, eq(agents.key, runAgents.agentKey))
    .where(inArray(runAgents.runId, ids))
    .groupBy(agents.phase, runAgents.status);

  return rows;
}

/** Each agent's most recent assignment across the newest runs. */
export async function getAgentLoad(limitRuns = 6) {
  const recent = await getDb()
    .select({ id: runs.id, title: runs.title, createdAt: runs.createdAt })
    .from(runs)
    .orderBy(desc(runs.createdAt))
    .limit(limitRuns);

  if (recent.length === 0) return [];

  const rows = await getDb()
    .select({
      agentKey: runAgents.agentKey,
      status: runAgents.status,
      runId: runAgents.runId,
      runTitle: runs.title,
      runCreatedAt: runs.createdAt,
    })
    .from(runAgents)
    .innerJoin(runs, eq(runs.id, runAgents.runId))
    .where(inArray(runAgents.runId, recent.map((row) => row.id)))
    .orderBy(desc(runs.createdAt));

  return rows.map((row) => ({ ...row, runCreatedAt: row.runCreatedAt.toISOString() }));
}
