import { NextResponse } from "next/server";

import { isRunActive, startExecution } from "@/server/engine/run";
import { appendEvent, getRunSummaryRow, retryTask } from "@/server/repositories/tasks";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/** Puts one failed task back in the queue and resumes the run. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; taskKey: string }> },
) {
  const { id, taskKey } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const run = await getRunSummaryRow(id);
    if (!run) return jsonError(404, "Run not found");
    if (run.status === "cancelled") return jsonError(409, "This run was cancelled");

    await retryTask(id, taskKey);
    await appendEvent(id, "info", `Retry requested for ${taskKey}`);
    if (!isRunActive(id)) startExecution(id, { resume: true });

    return NextResponse.json({ ok: true, taskKey }, { status: 202 });
  } catch (error) {
    console.error("[api/runs/:id/tasks/:taskKey/retry] failed", error);
    return jsonError(500, "Could not retry this task");
  }
}
