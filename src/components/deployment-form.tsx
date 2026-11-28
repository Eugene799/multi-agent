"use client";

import { useState } from "react";

import type { DeploymentSettings } from "@/config/settings";

export function DeploymentForm({
  initial,
  updatedAt,
}: {
  initial: DeploymentSettings;
  updatedAt: string | null;
}) {
  const [draft, setDraft] = useState<DeploymentSettings>(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(updatedAt);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/settings/deployment", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error?.message ?? "Deployment settings were rejected.");
        return;
      }
      setMessage("Deployment settings saved.");
      setSavedAt(payload.updatedAt ?? new Date().toISOString());
    } catch {
      setError("The server did not answer. Your edits are kept on this page.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4" aria-busy={pending}>
      <div className="panel">
        <div className="panel-head">
          <span className="label-mono text-text">Target</span>
          <span className="num text-2xs text-faint">
            {savedAt ? `saved ${savedAt.replace("T", " ").slice(0, 19)}Z` : "not saved yet"}
          </span>
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <div>
            <label htmlFor="deploy-target" className="label-mono text-faint">
              Platform
            </label>
            <select
              id="deploy-target"
              className="select mt-1.5"
              value={draft.target}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  target: event.target.value as DeploymentSettings["target"],
                }))
              }
            >
              <option value="none">No target yet</option>
              <option value="docker">Docker (self-hosted)</option>
              <option value="github">GitHub</option>
            </select>
          </div>
          <div>
            <label htmlFor="deploy-project" className="label-mono text-faint">
              Project name
            </label>
            <input
              id="deploy-project"
              className="input mt-1.5 font-mono text-sm"
              value={draft.projectName}
              onChange={(event) =>
                setDraft((current) => ({ ...current, projectName: event.target.value }))
              }
              maxLength={60}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="deploy-project-help"
            />
            <p id="deploy-project-help" className="mt-1 text-2xs text-faint">
              Lowercase letters, numbers and dashes.
            </p>
          </div>
          <div>
            <label htmlFor="deploy-branch" className="label-mono text-faint">
              Production branch
            </label>
            <input
              id="deploy-branch"
              className="input mt-1.5 font-mono text-sm"
              value={draft.productionBranch}
              onChange={(event) =>
                setDraft((current) => ({ ...current, productionBranch: event.target.value }))
              }
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div>
            <label htmlFor="deploy-repo" className="label-mono text-faint">
              Repository (GitHub target)
            </label>
            <input
              id="deploy-repo"
              className="input mt-1.5 font-mono text-sm"
              value={draft.repository}
              onChange={(event) =>
                setDraft((current) => ({ ...current, repository: event.target.value }))
              }
              placeholder="owner/name"
              maxLength={120}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="deploy-repo-help"
            />
            <p id="deploy-repo-help" className="mt-1 text-2xs text-faint">
              Where the deployer commits a build. The server needs GITHUB_TOKEN with write access.
            </p>
          </div>
          <div className="flex flex-col justify-end">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-muted">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-accent)]"
                checked={draft.autoDeploy}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, autoDeploy: event.target.checked }))
                }
              />
              Deploy on every successful build
            </label>
            <p className="text-2xs text-faint">
              A finished build still needs a deploy action from its workspace; this flag is stored
              for the run pipeline.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save deployment settings"}
        </button>
        <span role="status" aria-live="polite" className="text-xs">
          {error ? <span className="text-danger">{error}</span> : null}
          {message ? <span className="text-accent">{message}</span> : null}
        </span>
      </div>
    </form>
  );
}
