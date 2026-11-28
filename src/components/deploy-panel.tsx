"use client";

import { useEffect, useState } from "react";

export type DeploymentView = {
  id: string;
  target: string;
  status: string;
  branch: string | null;
  repository: string | null;
  commitSha: string | null;
  image: string | null;
  url: string | null;
  artifactCount: number;
  bytes: number;
  log: string[];
  error: string | null;
  createdAt: string;
};

const tone: Record<string, string> = {
  live: "badge badge-success",
  bundle: "badge badge-warn",
  building: "badge badge-warn",
  queued: "badge",
  failed: "badge badge-danger",
};

function when(iso: string): string {
  return iso.replace("T", " ").slice(0, 19) + "Z";
}

export function DeployPanel({
  runId,
  deployable,
  blockers,
  target,
}: {
  runId: string;
  deployable: boolean;
  blockers: string[];
  target: string;
}) {
  const [deployments, setDeployments] = useState<DeploymentView[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedBy, setBlockedBy] = useState<string[]>(blockers);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/runs/${runId}/deploy`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!cancelled && payload?.deployments) setDeployments(payload.deployments);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [runId]);

  async function deploy() {
    setPending(true);
    setError(null);
    setBlockedBy([]);
    try {
      const response = await fetch(`/api/runs/${runId}/deploy`, { method: "POST" });
      const payload = await response.json().catch(() => null);
      if (payload?.deployment) {
        setDeployments((current) => [payload.deployment, ...current]);
      }
      if (!response.ok) {
        setError(payload?.error ?? "The deploy was refused.");
        setBlockedBy(payload?.blockers ?? []);
      }
    } catch {
      setError("The server did not answer; nothing was deployed.");
    } finally {
      setPending(false);
    }
  }

  const latest = deployments[0] ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={deploy}
          disabled={pending || !deployable || target === "none"}
        >
          {pending ? "Deploying…" : "Deploy this build"}
        </button>
        <span className="text-2xs text-faint">
          Target: <span className="text-text">{target === "none" ? "not set" : target}</span>
        </span>
        {latest ? (
          <span className={tone[latest.status] ?? "badge"}>{latest.status}</span>
        ) : null}
      </div>

      {!deployable || blockedBy.length > 0 ? (
        <ul className="space-y-1 text-xs text-warn">
          {(blockedBy.length > 0 ? blockedBy : blockers).map((blocker) => (
            <li key={blocker}>· {blocker}</li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {latest ? (
        <div className="space-y-2 border border-line p-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-faint">
            <span className="label-mono text-text">{latest.target}</span>
            <span>{latest.artifactCount} file(s)</span>
            <span className="num">{latest.bytes} bytes</span>
            <span>{when(latest.createdAt)}</span>
            {latest.commitSha ? (
              <span className="font-mono text-accent">{latest.commitSha.slice(0, 8)}</span>
            ) : null}
            {latest.image ? <span className="font-mono">{latest.image}</span> : null}
          </div>
          {latest.url ? (
            <a className="link text-xs" href={latest.url} target="_blank" rel="noreferrer">
              {latest.url}
            </a>
          ) : null}
          {latest.error ? <p className="text-xs text-danger">{latest.error}</p> : null}
          <ol className="max-h-40 space-y-0.5 overflow-auto font-mono text-2xs text-muted">
            {latest.log.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="text-xs text-faint">No deploy attempts for this build yet.</p>
      )}

      {deployments.length > 1 ? (
        <ul className="space-y-1 text-2xs text-faint">
          {deployments.slice(1).map((item) => (
            <li key={item.id}>
              <span className={tone[item.status] ?? "badge"}>{item.status}</span> {item.target} ·{" "}
              {when(item.createdAt)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
