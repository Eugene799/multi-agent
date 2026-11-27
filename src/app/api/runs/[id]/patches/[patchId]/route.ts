import { NextResponse } from "next/server";

import { appendEvent, decidePatch } from "@/server/repositories/tasks";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/** Applies or rejects a proposed file patch; applying is a controlled overwrite. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; patchId: string }> },
) {
  const { id, patchId } = await context.params;
  if (!isUuid(id) || !isUuid(patchId)) return jsonError(400, "Invalid run or patch id");

  const body = (await request.json().catch(() => ({}))) as { decision?: string };
  if (body.decision !== "applied" && body.decision !== "rejected") {
    return jsonError(422, 'decision must be "applied" or "rejected"');
  }

  try {
    const patch = await decidePatch(id, patchId, body.decision);
    if (!patch) return jsonError(404, "Patch not found");
    await appendEvent(
      id,
      body.decision === "applied" ? "success" : "warn",
      `Patch for ${patch.path} ${body.decision}`,
      patch.agentKey,
    );
    return NextResponse.json({ patch });
  } catch (error) {
    console.error("[api/runs/:id/patches/:patchId] failed", error);
    return jsonError(500, "Could not update this patch");
  }
}
