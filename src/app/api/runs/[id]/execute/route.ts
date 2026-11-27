import { NextResponse } from "next/server";

import { clampConcurrency, isRunActive, materialiseTasks, startExecution } from "@/server/engine/run";
import { appendEvent, getRunSummaryRow } from "@/server/repositories/tasks";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Starts (or resumes) the engine for a run. Returns immediately: the scheduler
 * keeps running in this process and the durable task rows are the source of
 * truth for progress, so the workspace can poll or stream whatever it needs.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const run = await getRunSummaryRow(id);
    if (!run) return jsonError(404, "Run not found");
    if (run.status === "cancelled") return jsonError(409, "This run was cancelled");

    const body = (await request.json().catch(() => ({}))) as {
      concurrency?: number;
      resume?: boolean;
    };

    const concurrency = clampConcurrency(body.concurrency, run.concurrency);
    const taskCount = await materialiseTasks(id, concurrency);

    if (!isRunActive(id)) {
      await appendEvent(id, "info", `Execution queued: ${taskCount} task(s) at concurrency ${concurrency}`);
      const started = startExecution(id, { concurrency, resume: Boolean(body.resume) });
      return NextResponse.json({ started, concurrency, taskCount }, { status: 202 });
    }

    return NextResponse.json(
      { started: false, concurrency, taskCount, message: "This run is already executing" },
      { status: 202 },
    );
  } catch (error) {
    console.error("[api/runs/:id/execute] failed", error);
    return jsonError(
      500,
      error instanceof Error ? error.message : "Could not start this run",
    );
  }
}
