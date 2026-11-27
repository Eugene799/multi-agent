import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import { AGENTS } from "@/config/agents";
import { getDb } from "@/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    const result = await getDb().execute<{ ok: number; agents: number }>(
      sql`select 1 as ok, (select count(*)::int from agents) as agents`,
    );
    const row = result.rows[0];
    return NextResponse.json({
      status: "ok",
      database: "connected",
      seededAgents: Number(row?.agents ?? 0),
      rosterAgents: AGENTS.length,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("[api/health] database check failed", error);
    return NextResponse.json(
      { status: "degraded", database: "unreachable", error: "Database check failed" },
      { status: 503 },
    );
  }
}
