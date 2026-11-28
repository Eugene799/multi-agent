import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import type { ReleaseManifest } from "@/core/deploy/manifest";

const run = promisify(execFile);

export type DockerDeployInput = {
  projectName: string;
  runId: string;
  manifest: ReleaseManifest;
  files: Array<{ path: string; content: string }>;
  branch: string;
};

export type DockerDeployResult = {
  /** live: image built and a container answered; bundle: files only; failed. */
  status: "live" | "bundle" | "failed";
  log: string[];
  image: string | null;
  url: string | null;
  error: string | null;
};

/** A dependency-free static server, so the image needs no npm install at runtime. */
const SERVER = `import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = "/srv/site";
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".md": "text/markdown; charset=utf-8",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(root)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  if (url.pathname.endsWith("/")) path = join(path, "index.html");
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    try {
      const body = await readFile(join(root, "index.html"));
      res.writeHead(200, { "content-type": types[".html"] });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  }
}).listen(8080, "0.0.0.0");
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A build whose artifacts are source files still needs a page to land on. */
function releaseIndex(projectName: string, runId: string, manifest: ReleaseManifest): string {
  const rows = manifest.files
    .map(
      (file) =>
        `<li><a href="/${encodeURI(file.path)}">${escapeHtml(file.path)}</a> <span>${file.bytes} B</span></li>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(projectName)} · ${escapeHtml(runId.slice(0, 8))}</title>
<style>
body{font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:#0C1116;color:#E8EEF3;margin:0;padding:32px}
h1{font-size:18px;margin:0 0 4px}
p{color:#8FA3B0;margin:0 0 24px}
ul{list-style:none;padding:0;margin:0;max-width:900px}
li{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #1C2732;padding:6px 0}
a{color:#4FD1A5;text-decoration:none}
a:hover{text-decoration:underline}
span{color:#5C707E}
</style>
</head>
<body>
<h1>${escapeHtml(projectName)}</h1>
<p>release ${escapeHtml(runId.slice(0, 8))} · ${manifest.files.length} file(s) · ${manifest.totalBytes} bytes</p>
<ul>
${rows}
</ul>
</body>
</html>
`;
}

function dockerfile(entrypoint: string | null): string {
  return `FROM node:22-alpine
WORKDIR /srv
COPY site ./site
COPY server.mjs ./server.mjs
EXPOSE 8080
${entrypoint ? `ENV HEXADE_ENTRYPOINT=${entrypoint}\n` : ""}CMD ["node", "server.mjs"]
`;
}

function composeFile(container: string, image: string, port: number): string {
  return `services:
  app:
    image: ${image}
    container_name: ${container}
    restart: unless-stopped
    ports:
      - "${port}:8080"
`;
}

async function dockerAvailable(): Promise<boolean> {
  try {
    await run("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

function freePort(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 1000;
  return 4200 + hash;
}

/**
 * Writes the release bundle, then builds and starts it when a Docker daemon is
 * reachable. Without a daemon the files are still written and the deploy is
 * recorded as a bundle — never reported as live.
 */
export async function deployWithDocker(
  input: DockerDeployInput,
  bundleRoot: string,
  log: (line: string) => void,
): Promise<DockerDeployResult> {
  const lines: string[] = [];
  const note = (line: string) => {
    lines.push(line);
    log(line);
  };

  const dir = join(bundleRoot, input.projectName, input.runId);
  const siteDir = join(dir, "site");
  await rm(dir, { recursive: true, force: true });
  await mkdir(siteDir, { recursive: true });

  for (const file of input.files) {
    const target = join(siteDir, file.path);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }
  if (!input.manifest.entrypoint) {
    await writeFile(
      join(siteDir, "index.html"),
      releaseIndex(input.projectName, input.runId, input.manifest),
      "utf8",
    );
    note("No HTML entrypoint in the artifacts; wrote a release index page.");
  }
  await writeFile(join(dir, "server.mjs"), SERVER, "utf8");
  await writeFile(join(dir, "Dockerfile"), dockerfile(input.manifest.entrypoint), "utf8");
  await writeFile(
    join(dir, "release.json"),
    `${JSON.stringify(
      {
        project: input.projectName,
        runId: input.runId,
        branch: input.branch,
        entrypoint: input.manifest.entrypoint,
        files: input.manifest.files,
        totalBytes: input.manifest.totalBytes,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  note(`Bundle written: ${input.manifest.files.length} file(s), ${input.manifest.totalBytes} bytes`);

  const image = `hexade/${input.projectName}:${input.runId.slice(0, 8)}`;
  const container = `hexade-${input.projectName}`;
  const port = freePort(input.runId);
  await writeFile(join(dir, "compose.yml"), composeFile(container, image, port), "utf8");

  if (!(await dockerAvailable())) {
    note("Docker daemon not reachable; wrote the bundle and compose file only.");
    return { status: "bundle", log: lines, image: null, url: null, error: null };
  }

  try {
    note(`docker build -t ${image}`);
    const build = await run("docker", ["build", "-t", image, dir], { timeout: 600_000 });
    const tail = build.stderr.trim().split("\n").slice(-3).join(" | ");
    if (tail) note(tail);

    await run("docker", ["rm", "-f", container], { timeout: 30_000 }).catch(() => {});
    note(`docker run -d --name ${container} -p ${port}:8080`);
    const started = await run("docker", [
      "run",
      "-d",
      "--name",
      container,
      "-p",
      `${port}:8080`,
      image,
    ]);
    const containerId = started.stdout.trim().slice(0, 12);

    let answered = false;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, {
          signal: AbortSignal.timeout(2000),
        });
        // Any real HTTP answer proves the server is up; a 404 still means
        // the process is listening, so it is not a failed deploy.
        answered = response.status < 500;
        if (answered) break;
      } catch {
        // container still starting
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }

    if (!answered) {
      note(`Container ${containerId} started but did not answer on port ${port}.`);
      return {
        status: "failed",
        log: lines,
        image,
        url: null,
        error: "The container started but never answered a request.",
      };
    }

    note(`Container ${containerId} answering on http://localhost:${port}`);
    return { status: "live", log: lines, image, url: `http://localhost:${port}`, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    note(`Docker step failed: ${message}`);
    return { status: "failed", log: lines, image: null, url: null, error: message };
  }
}
