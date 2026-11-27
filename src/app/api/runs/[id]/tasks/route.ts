import { NextResponse } from "next/server";

import { isRunActive } from "@/server/engine/run";
import {
  getRunContext,
  getRunSummaryRow,
  listClaims,
  listPatches,
  listTaskRecords,
} from "@/server/repositories/tasks";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/** Durable task state for the workspace: tasks, context, ownership and patches. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const run = await getRunSummaryRow(id);
    if (!run) return jsonError(404, "Run not found");

    const [tasks, runContextRecord, claims, patches] = await Promise.all([
      listTaskRecords(id),
      getRunContext(id),
      listClaims(id),
      listPatches(id),
    ]);

    return NextResponse.json({
      run: {
        id: run.id,
        status: run.status,
        concurrency: run.concurrency,
        startedAt: run.startedAt ? run.startedAt.toISOString() : null,
        finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
      },
      active: isRunActive(id),
      tasks,
      context: runContextRecord,
      claims,
      patches,
    });
  } catch (error) {
    console.error("[api/runs/:id/tasks] failed", error);
    return jsonError(500, "Could not read the task queue");
  }
}
