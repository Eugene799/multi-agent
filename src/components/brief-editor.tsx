"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { LIMITS, PROJECT_KINDS, type ProjectKind } from "@/config/app";

export function BriefEditor({
  runId,
  initialPrompt,
  initialKind,
  initialMaxAgents,
  locked,
}: {
  runId: string;
  initialPrompt: string;
  initialKind: ProjectKind;
  initialMaxAgents: number;
  locked: boolean;
}) {
  const router = useRouter();
  const promptId = useId();
  const statusId = useId();

  const [prompt, setPrompt] = useState(initialPrompt);
  const [kind, setKind] = useState<ProjectKind>(initialKind);
  const [maxAgents, setMaxAgents] = useState(initialMaxAgents);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trimmed = prompt.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < LIMITS.promptMin;
  const dirty =
    trimmed !== initialPrompt || kind !== initialKind || maxAgents !== initialMaxAgents;
  const canSave = !locked && dirty && trimmed.length >= LIMITS.promptMin && !pending;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;

    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch(`/api/runs/${runId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, projectKind: kind, maxAgents }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error?.message ?? "The plan could not be revised.");
        return;
      }
      setMessage(`Plan revised to ${payload.run.agentCount} agents. Status reset to planned.`);
      router.refresh();
    } catch {
      setError("The server did not answer. Your brief is kept on this page.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3" aria-busy={pending}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={promptId} className="label-mono text-text">
          Brief
        </label>
        <span className="num text-2xs text-faint">
          {trimmed.length} / {LIMITS.promptMax}
        </span>
      </div>
      <textarea
        id={promptId}
        className="textarea min-h-[128px]"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        maxLength={LIMITS.promptMax}
        aria-describedby={statusId}
        aria-invalid={tooShort ? true : undefined}
        disabled={pending}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${promptId}-kind`} className="label-mono text-faint">
            Project type
          </label>
          <select
            id={`${promptId}-kind`}
            className="select mt-1.5"
            value={kind}
            onChange={(event) => setKind(event.target.value as ProjectKind)}
            disabled={locked || pending}
          >
            {PROJECT_KINDS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${promptId}-crew`} className="label-mono text-faint">
            Crew size · {maxAgents}
          </label>
          <input
            id={`${promptId}-crew`}
            type="range"
            min={4}
            max={16}
            step={1}
            value={maxAgents}
            onChange={(event) => setMaxAgents(Number(event.target.value))}
            className="mt-1.5 h-11 w-full accent-[var(--color-accent)]"
            disabled={locked || pending}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary btn-sm min-h-9" disabled={!canSave}>
          {pending ? "Re-planning…" : "Save brief and re-plan"}
        </button>
        <span id={statusId} role="status" aria-live="polite" className="text-2xs">
          {error ? (
            <span className="text-danger">{error}</span>
          ) : message ? (
            <span className="text-accent">{message}</span>
          ) : tooShort ? (
            <span className="text-warn">At least {LIMITS.promptMin} characters needed.</span>
          ) : locked ? (
            <span className="text-faint">Cancel the run before re-planning it.</span>
          ) : dirty ? (
            <span className="text-faint">Unsaved changes replace the current ladder.</span>
          ) : (
            <span className="text-faint">Saving re-plans the crew and resets status to planned.</span>
          )}
        </span>
      </div>
    </form>
  );
}
