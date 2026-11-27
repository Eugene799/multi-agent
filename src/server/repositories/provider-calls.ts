import { and, desc, eq, sql } from "drizzle-orm";

import type { ProviderCallRecord, ProviderCallStats } from "@/core/types";
import { getDb } from "@/db/client";
import { providerCalls, type ProviderCallRow } from "@/db/schema";

export type RecordProviderCallInput = {
  runId?: string | null;
  agentKey?: string | null;
  provider: string;
  model: string;
  endpoint: string;
  purpose?: string;
  ok: boolean;
  httpStatus?: number | null;
  latencyMs: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  requestId?: string | null;
  finishReason?: string | null;
  responseText?: string | null;
  errorText?: string | null;
};

function toRecord(row: ProviderCallRow): ProviderCallRecord {
  return {
    id: row.id,
    runId: row.runId,
    agentKey: row.agentKey,
    provider: row.provider,
    model: row.model,
    endpoint: row.endpoint,
    purpose: row.purpose,
    ok: row.ok,
    httpStatus: row.httpStatus,
    latencyMs: row.latencyMs,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    totalTokens: row.totalTokens,
    requestId: row.requestId,
    finishReason: row.finishReason,
    responseText: row.responseText,
    errorText: row.errorText,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Persists one attempted provider request (successful or failed). */
export async function recordProviderCall(
  input: RecordProviderCallInput,
): Promise<ProviderCallRecord> {
  const [row] = await getDb()
    .insert(providerCalls)
    .values({
      runId: input.runId ?? null,
      agentKey: input.agentKey ?? null,
      provider: input.provider,
      model: input.model,
      endpoint: input.endpoint,
      purpose: input.purpose ?? "connection_test",
      ok: input.ok,
      httpStatus: input.httpStatus ?? null,
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      totalTokens: input.totalTokens ?? null,
      requestId: input.requestId ?? null,
      finishReason: input.finishReason ?? null,
      responseText: input.responseText ?? null,
      errorText: input.errorText ?? null,
    })
    .returning();

  if (!row) throw new Error("Provider call insert returned no row");
  return toRecord(row);
}

export async function listRecentProviderCalls(
  provider?: string,
  limit = 8,
): Promise<ProviderCallRecord[]> {
  const where = provider
    ? and(eq(providerCalls.provider, provider), eq(providerCalls.purpose, "connection_test"))
    : eq(providerCalls.purpose, "connection_test");
  const rows = await getDb()
    .select()
    .from(providerCalls)
    .where(where)
    .orderBy(desc(providerCalls.createdAt))
    .limit(Math.min(Math.max(limit, 1), 50));
  return rows.map(toRecord);
}

export async function getProviderCallStats(provider: string): Promise<ProviderCallStats> {
  const [row] = await getDb()
    .select({
      calls: sql<number>`count(*)::int`,
      succeeded: sql<number>`count(*) filter (where ok)::int`,
      avgLatencyMs: sql<number | null>`avg(latency_ms)`,
      lastAt: sql<string | null>`max(created_at)::text`,
      inputTokens: sql<number>`coalesce(sum(input_tokens), 0)::int`,
      outputTokens: sql<number>`coalesce(sum(output_tokens), 0)::int`,
    })
    .from(providerCalls)
    .where(and(eq(providerCalls.provider, provider), eq(providerCalls.purpose, "connection_test")));

  const calls = row?.calls ?? 0;
  return {
    calls,
    succeeded: row?.succeeded ?? 0,
    failed: calls - (row?.succeeded ?? 0),
    avgLatencyMs:
      row?.avgLatencyMs === null || row?.avgLatencyMs === undefined
        ? null
        : Math.round(Number(row.avgLatencyMs)),
    lastAt: row?.lastAt ?? null,
    inputTokens: row?.inputTokens ?? 0,
    outputTokens: row?.outputTokens ?? 0,
  };
}

export async function getProviderCall(id: string): Promise<ProviderCallRecord | null> {
  const [row] = await getDb()
    .select()
    .from(providerCalls)
    .where(eq(providerCalls.id, id))
    .limit(1);
  return row ? toRecord(row) : null;
}
