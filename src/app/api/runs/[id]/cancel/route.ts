import { NextResponse } from "next/server";

import { cancelRun, getRun } from "@/server/repositories/runs";
import { abortRun } from "@/server/engine/run";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const run = await cancelRun(id);
    if (!run) return jsonError(404, "Run not found");
    abortRun(id);
    return NextResponse.json({ run });
  } catch (error) {
    console.error("[api/runs/:id/cancel] failed", error);
    return jsonError(500, "Could not cancel this run");
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const run = await getRun(id);
    if (!run) return jsonError(404, "Run not found");
    return NextResponse.json({ status: run.status });
  } catch (error) {
    console.error("[api/runs/:id/cancel] read failed", error);
    return jsonError(500, "Could not read the run status");
  }
}
