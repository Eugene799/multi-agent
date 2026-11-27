import { NextResponse } from "next/server";

import { LIMITS, PROJECT_KINDS, type ProjectKind } from "@/config/app";
import { AGENTS } from "@/config/agents";
import { getServerEnv } from "@/config/env";
import { planRun } from "@/core/orchestrator/planner";
import { createRun, listRuns } from "@/server/repositories/runs";
import { jsonError, readJson, zodDetails } from "@/server/http";
import { createRunSchema } from "@/server/validation/runs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  const limit = rawLimit ? Number(rawLimit) : LIMITS.runsListDefault;

  if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.runsListMax) {
    return jsonError(400, `limit must be an integer between 1 and ${LIMITS.runsListMax}`);
  }

  try {
    const items = await listRuns(limit);
    return NextResponse.json({ items, count: items.length });
  } catch (error) {
    console.error("[api/runs] list failed", error);
    return jsonError(500, "Could not load runs. Is the database migrated and running?");
  }
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await request.formData();
    const parsed = createRunSchema.safeParse({
      prompt: String(form.get("prompt") ?? ""),
      projectKind: String(form.get("projectKind") ?? ""),
      maxAgents: Number(form.get("maxAgents")) || undefined,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Invalid run request";
      return NextResponse.redirect(
        new URL(`/build/new?error=${encodeURIComponent(message)}`, request.url),
        303,
      );
    }

    const run = await createRunFromBrief(parsed.data);
    if (!run) {
      return NextResponse.redirect(
        new URL("/build/new?error=Could not create the run", request.url),
        303,
      );
    }
    return NextResponse.redirect(new URL(`/build/${run.id}`, request.url), 303);
  }

  const body = await readJson(request);
  if (body === undefined) {
    return jsonError(415, "Send a JSON body with Content-Type: application/json");
  }

  const parsed = createRunSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "Invalid run request", zodDetails(parsed.error));
  }

  const projectKind = parsed.data.projectKind as ProjectKind;
  const env = getServerEnv();
  const maxAgents = Math.min(parsed.data.maxAgents ?? env.HEXADE_MAX_AGENTS, 16);

  const plan = planRun({ prompt: parsed.data.prompt, projectKind }, { maxAgents });

  try {
    const run = await createRun({
      prompt: parsed.data.prompt,
      projectKind,
      maxAgents,
      plan,
    });
    return NextResponse.json({ run }, { status: 201 });
  } catch (error) {
    console.error("[api/runs] create failed", error);
    const message = error instanceof Error ? error.message : "";
    if (message.includes("agents_agent_key")) {
      return jsonError(503, "Agent roster is not seeded. Run `npm run db:seed`.");
    }
    return jsonError(500, "Could not create the run. Check the database connection and migrations.");
  }
}

export function OPTIONS() {
  return NextResponse.json(
    { kinds: PROJECT_KINDS, agents: AGENTS.length, limits: LIMITS },
    { status: 200 },
  );
}

async function createRunFromBrief(data: {
  prompt: string;
  projectKind?: string;
  maxAgents?: number;
}) {
  const projectKind = data.projectKind as ProjectKind;
  const env = getServerEnv();
  const maxAgents = Math.min(data.maxAgents ?? env.HEXADE_MAX_AGENTS, 16);
  const plan = planRun({ prompt: data.prompt, projectKind }, { maxAgents });

  try {
    return await createRun({ prompt: data.prompt, projectKind, maxAgents, plan });
  } catch (error) {
    console.error("[api/runs] create failed", error);
    return null;
  }
}
