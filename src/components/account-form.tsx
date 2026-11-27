"use client";

import { useState } from "react";

import type { AccountSettings } from "@/config/settings";

export function AccountForm({
  initial,
  updatedAt,
}: {
  initial: AccountSettings;
  updatedAt: string | null;
}) {
  const [draft, setDraft] = useState<AccountSettings>(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(updatedAt);

  const zones = Array.from(
    new Set([
      draft.timezone,
      "UTC",
      "Europe/London",
      "Europe/Berlin",
      "America/New_York",
      "America/Chicago",
      "America/Los_Angeles",
      "Asia/Kolkata",
      "Asia/Singapore",
      "Australia/Sydney",
    ]),
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/settings/account", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error?.message ?? "Profile changes were rejected.");
        return;
      }
      setMessage("Profile saved.");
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
          <span className="label-mono text-text">Operator profile</span>
          <span className="num text-2xs text-faint">
            {savedAt ? `saved ${savedAt.replace("T", " ").slice(0, 19)}Z` : "not saved yet"}
          </span>
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <div>
            <label htmlFor="account-name" className="label-mono text-faint">
              Display name
            </label>
            <input
              id="account-name"
              className="input mt-1.5"
              value={draft.displayName}
              onChange={(event) =>
                setDraft((current) => ({ ...current, displayName: event.target.value }))
              }
              maxLength={60}
              autoComplete="name"
            />
          </div>
          <div>
            <label htmlFor="account-workspace" className="label-mono text-faint">
              Workspace name
            </label>
            <input
              id="account-workspace"
              className="input mt-1.5"
              value={draft.workspaceName}
              onChange={(event) =>
                setDraft((current) => ({ ...current, workspaceName: event.target.value }))
              }
              maxLength={60}
              autoComplete="organization"
            />
          </div>
          <div>
            <label htmlFor="account-timezone" className="label-mono text-faint">
              Timezone
            </label>
            <select
              id="account-timezone"
              className="select mt-1.5"
              value={draft.timezone}
              onChange={(event) =>
                setDraft((current) => ({ ...current, timezone: event.target.value }))
              }
            >
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
            <p className="mt-1 text-2xs text-faint">
              Run logs stay in UTC; this only labels your local view.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        <span role="status" aria-live="polite" className="text-xs">
          {error ? <span className="text-danger">{error}</span> : null}
          {message ? <span className="text-accent">{message}</span> : null}
        </span>
      </div>
    </form>
  );
}
