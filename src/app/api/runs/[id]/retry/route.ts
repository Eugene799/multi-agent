import { NextResponse } from "next/server";

import { getRun, retryRun } from "@/server/repositories/runs";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  try {
    const before = await getRun(id);
    if (!before) return jsonError(404, "Run not found");
    if (!["failed", "cancelled"].includes(before.status)) {
      return jsonError(409, "Only a failed or cancelled run can be retried");
    }

    const run = await retryRun(id);
    return NextResponse.json({ run });
  } catch (error) {
    console.error("[api/runs/:id/retry] failed", error);
    return jsonError(500, "Could not retry this run");
  }
}
