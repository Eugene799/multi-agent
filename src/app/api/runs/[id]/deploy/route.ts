import { NextResponse } from "next/server";

import { deployRun } from "@/server/deploy";
import { isUuid, jsonError } from "@/server/http";
import { listDeploymentsForRun } from "@/server/repositories/deployments";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");
  return NextResponse.json({ deployments: await listDeploymentsForRun(id) });
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  let target: string | undefined;
  try {
    const body = (await request.json()) as { target?: unknown };
    if (typeof body.target === "string" && body.target.length > 0) target = body.target;
  } catch {
    // A deploy with no body uses the configured target.
  }

  const outcome = await deployRun(id, target);
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, blockers: outcome.blockers, deployment: outcome.deployment },
      { status: 409 },
    );
  }
  return NextResponse.json({ deployment: outcome.deployment }, { status: 201 });
}
