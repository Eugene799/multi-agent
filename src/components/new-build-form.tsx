"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";

import { LIMITS, PROJECT_KINDS, type ProjectKind } from "@/config/app";

type FieldError = { path: string; message: string };

export function NewBuildForm({
  defaultMaxAgents,
  presetKind = null,
  presetPrompt = "",
  initialError = null,
}: {
  defaultMaxAgents: number;
  presetKind?: ProjectKind | null;
  presetPrompt?: string;
  initialError?: string | null;
}) {
  const router = useRouter();
  const promptId = useId();
  const errorId = useId();

  const [prompt, setPrompt] = useState(presetPrompt);
  const [kind, setKind] = useState<ProjectKind>(presetKind ?? "app");
  const [maxAgents, setMaxAgents] = useState(defaultMaxAgents);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [details, setDetails] = useState<FieldError[]>([]);

  const trimmed = prompt.trim();
  const promptError = useMemo(() => {
    if (trimmed.length === 0) return null;
    if (trimmed.length < LIMITS.promptMin) {
      return `A few more words: ${trimmed.length}/${LIMITS.promptMin} characters.`;
    }
    return null;
  }, [trimmed.length]);

  const canSubmit = trimmed.length >= LIMITS.promptMin && trimmed.length <= LIMITS.promptMax && !pending;
  const selected = PROJECT_KINDS.find((entry) => entry.value === kind);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      setError(
        trimmed.length < LIMITS.promptMin
          ? `Describe the build in at least ${LIMITS.promptMin} characters before submitting.`
          : null,
      );
      return;
    }

    setPending(true);
    setError(null);
    setDetails([]);

    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, projectKind: kind, maxAgents }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setError(payload?.error?.message ?? "The planner rejected this brief.");
        setDetails(Array.isArray(payload?.error?.details) ? payload.error.details : []);
        setPending(false);
        return;
      }

      router.push(`/build/${payload.run.id}`);
    } catch {
      setError("The planner could not be reached. Check the server and try again.");
      setPending(false);
    }
  }

  return (
    <form
      method="post"
      action="/api/runs"
      onSubmit={submit}
      className="space-y-5"
      noValidate
      aria-busy={pending}
    >
      <div className="panel">
        <div className="panel-head">
          <label htmlFor={promptId} className="label-mono text-text">
            Brief · what to build
          </label>
          <span className={`num text-2xs ${promptError ? "text-warn" : "text-faint"}`}>
            {trimmed.length} / {LIMITS.promptMax}
          </span>
        </div>
        <div className="p-4">
          <textarea
            id={promptId}
            name="prompt"
            className="textarea"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={`${selected?.example ?? ""}`}
            aria-invalid={promptError ? true : undefined}
            aria-describedby={promptError ? errorId : undefined}
            maxLength={LIMITS.promptMax}
            spellCheck
          />
          {promptError ? (
            <p id={errorId} className="mt-2 text-xs text-warn">
              {promptError}
            </p>
          ) : (
            <p className="mt-2 text-2xs text-faint">
              Name the audience, the core screens and the one outcome the build must reach.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="label-mono text-faint">Try</span>
            {PROJECT_KINDS.map((entry) => (
              <a
                key={entry.value}
                href={`/build/new?example=${entry.value}`}
                className="btn btn-ghost btn-sm"
                onClick={(event) => {
                  event.preventDefault();
                  setPrompt(entry.example);
                  setKind(entry.value);
                  setError(null);
                }}
              >
                {entry.label} example
              </a>
            ))}
          </div>
        </div>
      </div>

      <fieldset className="panel">
        <legend className="sr-only">Project type</legend>
        <div className="panel-head">
          <span className="label-mono text-text">Project type</span>
          <span className="num text-2xs text-faint">sets the crew weight</span>
        </div>
        <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
          {PROJECT_KINDS.map((entry) => {
            const active = kind === entry.value;
            return (
              <label
                key={entry.value}
                className={`flex cursor-pointer flex-col gap-1 p-4 transition-colors duration-150 ${
                  active ? "bg-surface-2" : "bg-surface hover:bg-surface-2"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-[12.5px] text-text">{entry.label}</span>
                  <input
                    type="radio"
                    name="projectKind"
                    value={entry.value}
                    checked={active}
                    onChange={() => setKind(entry.value)}
                    className="h-4 w-4 accent-[var(--color-accent)]"
                  />
                </span>
                <span className="text-2xs leading-relaxed text-muted">{entry.blurb}</span>
                {active ? (
                  <span className="mt-1 text-2xs text-accent">selected · {entry.value}</span>
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="panel">
        <div className="panel-head">
          <label htmlFor="maxAgents" className="label-mono text-text">
            Crew size
          </label>
          <span className="num text-2xs text-accent">{maxAgents} agents max</span>
        </div>
        <div className="flex flex-col gap-3 p-4">
          <input
            id="maxAgents"
            name="maxAgents"
            type="range"
            min={4}
            max={16}
            step={1}
            value={maxAgents}
            onChange={(event) => setMaxAgents(Number(event.target.value))}
            className="h-11 w-full accent-[var(--color-accent)]"
          />
          <div className="flex justify-between text-2xs text-faint">
            <span>4 · lean crew</span>
            <span>16 · full crew</span>
          </div>
        </div>
      </div>

      {error ? (
        <div role="alert" className="panel border-danger/40 bg-[#ff8f7d0f]">
          <div className="px-4 py-3">
            <p className="font-display text-sm text-danger">Brief rejected</p>
            <p className="mt-1 text-xs text-muted">{error}</p>
            {details.length > 0 ? (
              <ul className="mt-2 space-y-1 text-2xs text-muted">
                {details.map((detail, index) => (
                  <li key={`${detail.path}-${index}`}>
                    <span className="num text-danger">{detail.path || "brief"}</span> ·{" "}
                    {detail.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
          {pending ? "Planning crew…" : "Plan this build"}
        </button>
        <a href="/runs" className="btn btn-ghost">
          Build history
        </a>
        <p className="text-2xs text-faint">
          Planning writes a run and its agent ladder to the database; Start on the workspace runs them.
        </p>
      </div>
    </form>
  );
}
