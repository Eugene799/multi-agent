import { createHash } from "node:crypto";

export type DeployArtifact = {
  path: string;
  content: string | null;
  bytes: number;
  kind: string;
};

export type DeployTest = { status: string };

export type Deployability = {
  deployable: boolean;
  blockers: string[];
};

export type ReleaseFile = {
  path: string;
  bytes: number;
  sha256: string;
};

export type ReleaseManifest = {
  files: ReleaseFile[];
  totalBytes: number;
  /** First HTML entrypoint the bundle can be served from, if any. */
  entrypoint: string | null;
};

/** Only plain relative paths are allowed in a release; never escape the bundle. */
export function safeRelativePath(path: string): string | null {
  const clean = path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (clean.length === 0) return null;
  if (clean.startsWith("/")) return null;
  if (clean.includes("\0")) return null;
  const parts = clean.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return null;
  return clean;
}

/**
 * What must be true before anything leaves the workspace: the run finished,
 * and no test in the report is still failing. A "blocked" verdict here is the
 * only thing that stops a deploy, so the reasons are returned, not a boolean.
 */
export function assessDeployability(runStatus: string, tests: DeployTest[]): Deployability {
  const blockers: string[] = [];
  if (runStatus !== "complete") {
    blockers.push(`The run is ${runStatus}; only a complete build can ship.`);
  }
  const failed = tests.filter((test) => test.status === "failed").length;
  if (failed > 0) {
    blockers.push(`${failed} test(s) are failing in the latest report.`);
  }
  return { deployable: blockers.length === 0, blockers };
}

export function buildReleaseManifest(artifacts: DeployArtifact[]): ReleaseManifest {
  const files: ReleaseFile[] = [];
  let totalBytes = 0;
  let entrypoint: string | null = null;

  for (const artifact of artifacts) {
    const path = safeRelativePath(artifact.path);
    if (!path) continue;
    const content = artifact.content ?? "";
    const bytes = Buffer.byteLength(content, "utf8");
    files.push({
      path,
      bytes,
      sha256: createHash("sha256").update(content, "utf8").digest("hex"),
    });
    totalBytes += bytes;
    if (!entrypoint) {
      const lower = path.toLowerCase();
      if (lower === "index.html" || lower.endsWith("/index.html")) entrypoint = path;
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  if (!entrypoint) {
    entrypoint = files.find((file) => file.path.toLowerCase().endsWith(".html"))?.path ?? null;
  }
  return { files, totalBytes, entrypoint };
}
