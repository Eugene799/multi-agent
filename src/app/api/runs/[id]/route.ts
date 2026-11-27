import { NextResponse } from "next/server";

import type { ProjectKind } from "@/config/app";
import { getServerEnv } from "@/config/env";
import { planRun } from "@/core/orchestrator/planner";
import { getRun, reviseRunPlan } from "@/server/repositories/runs";
import { isUuid, jsonError, readJson, zodDetails } from "@/server/http";
import { createRunSchema } from "@/server/validation/runs";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  if (!isUuid(id)) {
    return jsonError(400, "Run id must be a UUID");
  }

  try {
    const run = await getRun(id);
    if (!run) return jsonError(404, "Run not found");
    return NextResponse.json({ run });
  } catch (error) {
    console.error("[api/runs/:id] read failed", error);
    return jsonError(500, "Could not load the run");
  }
}

/** Edits the brief and rebuilds the agent ladder in place. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  const body = await readJson(request);
  if (body === undefined) {
    return jsonError(415, "Send a JSON body with Content-Type: application/json");
  }

  const parsed = createRunSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Invalid build request", zodDetails(parsed.error));

  try {
    const existing = await getRun(id);
    if (!existing) return jsonError(404, "Run not found");
    if (existing.status === "running") {
      return jsonError(409, "Cancel or finish this run before re-planning it");
    }

    const projectKind = parsed.data.projectKind as ProjectKind;
    const maxAgents = Math.min(parsed.data.maxAgents ?? getServerEnv().HEXADE_MAX_AGENTS, 16);
    const plan = planRun({ prompt: parsed.data.prompt, projectKind }, { maxAgents });
    const run = await reviseRunPlan(id, {
      prompt: parsed.data.prompt,
      projectKind,
      maxAgents,
      plan,
    });

    return NextResponse.json({ run });
  } catch (error) {
    console.error("[api/runs/:id] revise failed", error);
    return jsonError(500, "Could not re-plan this run");
  }
}
