import { join } from "node:path";

import { eq } from "drizzle-orm";

import { assessDeployability, buildReleaseManifest, type DeployArtifact } from "@/core/deploy/manifest";
import { getDb } from "@/db/client";
import { artifacts } from "@/db/schema";
import { deployWithDocker } from "@/server/deploy/docker";
import { deployWithGithub } from "@/server/deploy/github";
import {
  createDeployment,
  updateDeployment,
  type DeploymentRecord,
} from "@/server/repositories/deployments";
import { getRun, listTestsForRun } from "@/server/repositories/runs";
import { getDeploymentSettings } from "@/server/repositories/settings";

export type DeployOutcome =
  | { ok: true; deployment: DeploymentRecord }
  | { ok: false; error: string; blockers?: string[]; deployment?: DeploymentRecord };

export const DEPLOY_TARGETS = ["docker", "github"] as const;
export type DeployTarget = (typeof DEPLOY_TARGETS)[number];

async function loadArtifactContent(runId: string): Promise<DeployArtifact[]> {
  const rows = await getDb()
    .select({ path: artifacts.path, content: artifacts.content, bytes: artifacts.bytes, kind: artifacts.kind })
    .from(artifacts)
    .where(eq(artifacts.runId, runId));
  return rows;
}

// One deploy per run at a time, kept in this process; the row's "building"
// status is the durable record that a previous attempt did not finish.
const active = new Set<string>();

export async function deployRun(runId: string, requested?: string): Promise<DeployOutcome> {
  const run = await getRun(runId);
  if (!run) return { ok: false, error: "Run not found." };

  const settings = await getDeploymentSettings();
  const target = (requested ?? settings.target) as DeployTarget | "none";
  if (target === "none" || !DEPLOY_TARGETS.includes(target as DeployTarget)) {
    return { ok: false, error: "Choose a deploy target in Deployment settings first." };
  }

  const assessment = assessDeployability(
    run.status,
    (await listTestsForRun(runId)).map((test) => ({ status: test.status })),
  );
  if (!assessment.deployable) {
    return { ok: false, error: "This build is not deployable yet.", blockers: assessment.blockers };
  }

  if (active.has(runId)) {
    return { ok: false, error: "A deploy for this run is already in progress." };
  }

  const artifactsWithContent = await loadArtifactContent(runId);
  const manifest = buildReleaseManifest(artifactsWithContent);
  if (manifest.files.length === 0) {
    return { ok: false, error: "This run produced no files to deploy.", blockers: ["No artifacts."] };
  }

  const repository = settings.repository || null;
  if (target === "github" && !repository) {
    return {
      ok: false,
      error: "Set a repository (owner/name) in Deployment settings for the GitHub target.",
    };
  }
  if (target === "github" && !process.env.GITHUB_TOKEN) {
    return { ok: false, error: "GITHUB_TOKEN is not set on the server; the GitHub target cannot push." };
  }

  active.add(runId);
  try {
    const deployment = await createDeployment({
      runId,
      target,
      projectName: settings.projectName,
      branch: target === "github" ? settings.productionBranch : null,
      repository: target === "github" ? repository : null,
      artifactCount: manifest.files.length,
      bytes: manifest.totalBytes,
    });

    const files = artifactsWithContent
      .filter((artifact) => artifact.content !== null)
      .map((artifact) => ({ path: artifact.path, content: artifact.content ?? "" }));

    if (target === "docker") {
      const result = await deployWithDocker(
        {
          projectName: settings.projectName,
          runId,
          manifest,
          files,
          branch: settings.productionBranch,
        },
        join(process.cwd(), ".deploys"),
        () => {},
      );
      const finished = await updateDeployment(deployment.id, {
        status: result.status,
        image: result.image,
        url: result.url,
        log: result.log,
        error: result.error,
        finishedAt: new Date(),
      });
      if (!finished) return { ok: false, error: "Deployment row disappeared." };
      if (result.status === "failed") {
        return { ok: false, deployment: finished, error: result.error ?? "The deploy failed." };
      }
      return { ok: true, deployment: finished };
    }

    const result = await deployWithGithub(
      process.env.GITHUB_TOKEN as string,
      {
        repository: repository as string,
        branch: settings.productionBranch,
        runId,
        projectName: settings.projectName,
        manifest,
        files,
      },
      () => {},
    );
    const finished = await updateDeployment(deployment.id, {
      status: result.status,
      commitSha: result.commitSha,
      url: result.url,
      log: result.log,
      error: result.error,
      finishedAt: new Date(),
    });
    if (!finished) return { ok: false, error: "Deployment row disappeared." };
    return result.status === "failed"
      ? { ok: false, deployment: finished, error: result.error ?? "Deploy failed." }
      : { ok: true, deployment: finished };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  } finally {
    active.delete(runId);
  }
}
