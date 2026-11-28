import { desc, eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { deployments, type DeploymentRow } from "@/db/schema";

export type DeploymentStatus = "queued" | "building" | "live" | "bundle" | "failed";

export type DeploymentRecord = {
  id: string;
  runId: string;
  target: string;
  status: DeploymentStatus;
  projectName: string;
  branch: string | null;
  repository: string | null;
  commitSha: string | null;
  image: string | null;
  url: string | null;
  artifactCount: number;
  bytes: number;
  log: string[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  createdAt: string;
};

export function toDeploymentRecord(row: DeploymentRow): DeploymentRecord {
  return {
    id: row.id,
    runId: row.runId,
    target: row.target,
    status: row.status as DeploymentStatus,
    projectName: row.projectName,
    branch: row.branch,
    repository: row.repository,
    commitSha: row.commitSha,
    image: row.image,
    url: row.url,
    artifactCount: row.artifactCount,
    bytes: row.bytes,
    log: row.log ?? [],
    error: row.error,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type CreateDeploymentInput = {
  runId: string;
  target: string;
  projectName: string;
  branch: string | null;
  repository: string | null;
  artifactCount: number;
  bytes: number;
};

export async function createDeployment(input: CreateDeploymentInput): Promise<DeploymentRecord> {
  const [row] = await getDb()
    .insert(deployments)
    .values({ ...input, status: "building" })
    .returning();
  if (!row) throw new Error("The deployment row was not written.");
  return toDeploymentRecord(row);
}

export async function updateDeployment(
  id: string,
  patch: Partial<{
    status: DeploymentStatus;
    commitSha: string | null;
    image: string | null;
    url: string | null;
    log: string[];
    error: string | null;
    finishedAt: Date | null;
  }>,
): Promise<DeploymentRecord | null> {
  const [row] = await getDb()
    .update(deployments)
    .set(patch)
    .where(eq(deployments.id, id))
    .returning();
  return row ? toDeploymentRecord(row) : null;
}

export async function getDeployment(id: string): Promise<DeploymentRecord | null> {
  const [row] = await getDb().select().from(deployments).where(eq(deployments.id, id)).limit(1);
  return row ? toDeploymentRecord(row) : null;
}

export async function listDeploymentsForRun(runId: string): Promise<DeploymentRecord[]> {
  const rows = await getDb()
    .select()
    .from(deployments)
    .where(eq(deployments.runId, runId))
    .orderBy(desc(deployments.createdAt))
    .limit(20);
  return rows.map(toDeploymentRecord);
}

export async function listRecentDeployments(limit = 10): Promise<DeploymentRecord[]> {
  const rows = await getDb()
    .select()
    .from(deployments)
    .orderBy(desc(deployments.createdAt))
    .limit(limit);
  return rows.map(toDeploymentRecord);
}
