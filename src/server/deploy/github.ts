import type { ReleaseManifest } from "@/core/deploy/manifest";

const API = "https://api.github.com";

export type GithubDeployInput = {
  repository: string;
  branch: string;
  runId: string;
  projectName: string;
  manifest: ReleaseManifest;
  files: Array<{ path: string; content: string }>;
};

export type GithubDeployResult = {
  status: "live" | "failed";
  log: string[];
  commitSha: string | null;
  url: string | null;
  error: string | null;
};

type GithubResponse = { ok: boolean; status: number; body: unknown };

async function github(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<GithubResponse> {
  const response = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
      "user-agent": "hexade-deployer",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { ok: response.ok, status: response.status, body };
}

function messageOf(response: GithubResponse): string {
  const body = response.body as { message?: string } | null;
  return body?.message ?? `HTTP ${response.status}`;
}

/**
 * Commits the release files to a branch through the Git Data API, so one
 * deploy is one commit that names the run. Nothing is force-pushed: an
 * update that loses the race is retried once against the new head.
 */
export async function deployWithGithub(
  token: string,
  input: GithubDeployInput,
  log: (line: string) => void,
): Promise<GithubDeployResult> {
  const lines: string[] = [];
  const note = (line: string) => {
    lines.push(line);
    log(line);
  };

  const [owner, name] = input.repository.split("/");
  if (!owner || !name) {
    return {
      status: "failed",
      log: lines,
      commitSha: null,
      url: null,
      error: "Repository must be owner/name.",
    };
  }

  const repo = await github(token, `/repos/${owner}/${name}`);
  if (!repo.ok) {
    const error = `Cannot read ${input.repository}: ${messageOf(repo)}`;
    note(error);
    return { status: "failed", log: lines, commitSha: null, url: null, error };
  }
  note(`Repository ${input.repository} reachable`);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const ref = await github(token, `/repos/${owner}/${name}/git/ref/heads/${input.branch}`);
    let parentSha: string | null = null;
    const refBody = ref.body as { object?: { sha?: string } } | null;
    if (ref.ok && refBody?.object?.sha) {
      parentSha = refBody.object.sha;
    } else if (ref.status === 404) {
      const repoBody = repo.body as { default_branch?: string } | null;
      const base = repoBody?.default_branch ?? "main";
      const baseRef = await github(token, `/repos/${owner}/${name}/git/ref/heads/${base}`);
      const baseSha = (baseRef.body as { object?: { sha?: string } } | null)?.object?.sha ?? null;
      if (!baseSha) {
        const error = `Branch ${input.branch} is missing and ${base} could not be read.`;
        note(error);
        return { status: "failed", log: lines, commitSha: null, url: null, error };
      }
      const created = await github(token, `/repos/${owner}/${name}/git/refs`, {
        method: "POST",
        body: { ref: `refs/heads/${input.branch}`, sha: baseSha },
      });
      if (!created.ok) {
        const error = `Could not create ${input.branch}: ${messageOf(created)}`;
        note(error);
        return { status: "failed", log: lines, commitSha: null, url: null, error };
      }
      note(`Created branch ${input.branch} from ${base}`);
      parentSha = baseSha;
    }

    const tree: Array<{ path: string; mode: "100644"; type: "blob"; sha: string }> = [];
    for (const file of input.files) {
      const blob = await github(token, `/repos/${owner}/${name}/git/blobs`, {
        method: "POST",
        body: { content: file.content, encoding: "utf8" },
      });
      if (!blob.ok) {
        const error = `Blob upload failed for ${file.path}: ${messageOf(blob)}`;
        note(error);
        return { status: "failed", log: lines, commitSha: null, url: null, error };
      }
      tree.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: (blob.body as { sha: string }).sha,
      });
    }
    note(`Uploaded ${tree.length} blob(s)`);

    const treeResponse = await github(token, `/repos/${owner}/${name}/git/trees`, {
      method: "POST",
      body: { tree },
    });
    if (!treeResponse.ok) {
      const error = `Tree creation failed: ${messageOf(treeResponse)}`;
      note(error);
      return { status: "failed", log: lines, commitSha: null, url: null, error };
    }
    const treeSha = (treeResponse.body as { sha: string }).sha;

    const commit = await github(token, `/repos/${owner}/${name}/git/commits`, {
      method: "POST",
      body: {
        message: `Deploy ${input.projectName} from run ${input.runId.slice(0, 8)}`,
        tree: treeSha,
        parents: parentSha ? [parentSha] : [],
      },
    });
    if (!commit.ok) {
      const error = `Commit failed: ${messageOf(commit)}`;
      note(error);
      return { status: "failed", log: lines, commitSha: null, url: null, error };
    }
    const commitSha = (commit.body as { sha: string }).sha;

    const update = await github(token, `/repos/${owner}/${name}/git/refs/heads/${input.branch}`, {
      method: "PATCH",
      body: { sha: commitSha, force: false },
    });
    if (update.ok) {
      note(`${commitSha.slice(0, 8)} pushed to ${input.repository}@${input.branch}`);
      return {
        status: "live",
        log: lines,
        commitSha,
        url: `https://github.com/${input.repository}/tree/${input.branch}`,
        error: null,
      };
    }
    if (update.status === 422 && attempt === 1) {
      note("Branch moved while committing; retrying against the new head.");
      continue;
    }
    const error = `Ref update failed: ${messageOf(update)}`;
    note(error);
    return { status: "failed", log: lines, commitSha: null, url: null, error };
  }

  return {
    status: "failed",
    log: lines,
    commitSha: null,
    url: null,
    error: "Branch kept moving; nothing was pushed.",
  };
}
