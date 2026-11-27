"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import type { PatchRecord, RunContextRecord, TaskRecord } from "@/core/types";

type Snapshot = {
  run: {
    id: string;
    status: string;
    concurrency: number;
    startedAt: string | null;
    finishedAt: string | null;
  };
  active: boolean;
  tasks: TaskRecord[];
  context: RunContextRecord | null;
  claims: Array<{ path: string; agentKey: string }>;
  patches: PatchRecord[];
};

const TERMINAL = new Set(["complete", "failed", "cancelled"]);

const STATUS_TONE: Record<string, string> = {
  running: "badge badge-info",
  done: "badge badge-accent",
  failed: "badge badge-danger",
  blocked: "badge badge-warn",
  cancelled: "badge badge-warn",
  pending: "badge",
};

function duration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/**
 * Live view of the orchestration engine: durable task rows, dependency state,
 * file claims and proposed patches. Everything shown here comes from
 * /api/runs/:id/tasks, so a reload or a second tab sees the same picture.
 */
export function EnginePanel({
  runId,
  initialStatus,
  initialConcurrency,
}: {
  runId: string;
  initialStatus: string;
  initialConcurrency: number;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [concurrency, setConcurrency] = useState(initialConcurrency);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/runs/${runId}/tasks`, { cache: "no-store" });
      const payload = (await response.json()) as Snapshot & { error?: { message?: string } };
      if (!response.ok) throw new Error(payload.error?.message ?? "Could not read task state");
      setSnapshot(payload);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read task state");
    }
  }, [runId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const shouldPoll =
      !snapshot || snapshot.active || !TERMINAL.has(snapshot.run.status);
    if (timer.current) clearInterval(timer.current);
    if (!shouldPoll) return;
    timer.current = setInterval(() => {
      setNow(Date.now());
      void load();
    }, 2500);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [load, snapshot]);

  const post = async (path: string, body: unknown, key: string) => {
    setBusy(key);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!response.ok) {
        const message =
          typeof payload.error === "string"
            ? payload.error
            : payload.error?.message ?? "Request failed";
        throw new Error(message);
      }
      await load();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed");
    } finally {
      setBusy(null);
    }
  };

  const status = snapshot?.run.status ?? initialStatus;
  const executing = Boolean(snapshot?.active) || status === "running";
  const tasks = snapshot?.tasks ?? [];
  const patches = snapshot?.patches ?? [];
  const claims = snapshot?.claims ?? [];
  const counts = tasks.reduce<Record<string, number>>((acc, task) => {
    acc[task.status] = (acc[task.status] ?? 0) + 1;
    return acc;
  }, {});
  const canExecute = status !== "cancelled";
  const started = Boolean(snapshot?.run.startedAt);
  const pendingPatches = patches.filter((patch) => patch.status === "proposed");
  const elapsed =
    snapshot?.run.startedAt && !snapshot.run.finishedAt
      ? now - new Date(snapshot.run.startedAt).getTime()
      : null;

  return (
    <section aria-label="Execution engine" className="panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="eyebrow">ORCHESTRATOR · TASK QUEUE</p>
          <h2 className="mt-1 font-display text-sm text-heading">Execution engine</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-2xs text-faint" htmlFor="concurrency">
            Agent slots
          </label>
          <input
            id="concurrency"
            type="number"
            min={1}
            max={16}
            value={concurrency}
            onChange={(event) => setConcurrency(Number(event.target.value))}
            className="input w-16 px-2 py-1 text-center num text-2xs"
          />
          <button
            type="button"
            className="btn btn-accent btn-sm"
            disabled={busy !== null || !canExecute}
            onClick={() =>
              void post(`/api/runs/${runId}/execute`, { concurrency, resume: started }, "start")
            }
          >
            {busy === "start" ? "Starting…" : started ? "Resume run" : "Start build"}
          </button>
        </div>
      </div>

      {error ? (
        <p className="border-b border-border px-4 py-2 text-xs text-danger">{error}</p>
      ) : null}

      <div className="grid grid-cols-2 gap-y-3 border-b border-border px-4 py-3 sm:grid-cols-4">
        <div>
          <p className="text-2xs text-faint">Engine</p>
          <p className="num text-sm text-text">
            {executing ? "executing" : status}
            {executing ? <span className="ml-2 animate-pulse text-accent">●</span> : null}
          </p>
        </div>
        <div>
          <p className="text-2xs text-faint">Tasks</p>
          <p className="num text-sm text-text">
            {counts.done ?? 0}/{tasks.length || "—"} done
          </p>
        </div>
        <div>
          <p className="text-2xs text-faint">Running / queued</p>
          <p className="num text-sm text-text">
            {counts.running ?? 0} / {(counts.pending ?? 0) + (counts.blocked ?? 0)}
          </p>
        </div>
        <div>
          <p className="text-2xs text-faint">Wall clock</p>
          <p className="num text-sm text-text">
            {elapsed !== null ? duration(elapsed) : snapshot?.run.finishedAt ? "finished" : "—"}
          </p>
        </div>
      </div>

      {tasks.length === 0 ? (
        <p className="px-4 py-6 text-xs text-muted">
          No task rows yet. Starting the build materialises one durable task per selected agent,
          wired to its dependencies.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem]">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Agent</th>
                <th scope="col">Status</th>
                <th scope="col">Depends on</th>
                <th scope="col" className="hidden md:table-cell">
                  Model
                </th>
                <th scope="col">Attempts</th>
                <th scope="col">Time</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {tasks.map((task, index) => (
                <tr key={task.taskKey}>
                  <td className="num w-8 text-faint">{String(index + 1).padStart(2, "0")}</td>
                  <td>
                    <p className="font-display text-[12.5px] text-text">{task.agentRole}</p>
                    <p className="text-2xs text-faint">{task.agentName}</p>
                    {task.error ? (
                      <p className="mt-1 max-w-[22rem] text-2xs text-danger">{task.error}</p>
                    ) : null}
                  </td>
                  <td>
                    <span className={STATUS_TONE[task.status] ?? "badge"}>{task.status}</span>
                  </td>
                  <td className="num text-2xs text-faint">
                    {task.dependsOn.length > 0 ? task.dependsOn.join(", ") : "—"}
                  </td>
                  <td className="hidden max-w-[14rem] truncate font-mono text-2xs text-muted md:table-cell">
                    {task.model ?? "—"}
                  </td>
                  <td className="num text-2xs text-muted">
                    {task.attempts}/{task.maxAttempts}
                  </td>
                  <td className="num text-2xs text-muted">{duration(task.durationMs)}</td>
                  <td className="text-right">
                    {task.status === "failed" || task.status === "blocked" ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy !== null}
                        onClick={() =>
                          void post(`/api/runs/${runId}/tasks/${task.taskKey}/retry`, {}, task.taskKey)
                        }
                      >
                        {busy === task.taskKey ? "Retrying…" : "Retry"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {snapshot?.context && snapshot.context.summary ? (
        <div className="border-t border-border px-4 py-3">
          <p className="text-2xs text-faint">Shared context ({claims.length} owned file(s))</p>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-2xs text-muted">
            {snapshot.context.summary}
          </p>
        </div>
      ) : null}

      {pendingPatches.length > 0 ? (
        <div className="border-t border-border px-4 py-3">
          <p className="text-2xs text-faint">
            Proposed patches — writes an agent could not make because the file is owned elsewhere
          </p>
          <ul className="mt-2 space-y-2">
            {pendingPatches.map((patch) => (
              <li
                key={patch.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-2xs text-text">{patch.path}</p>
                  <p className="text-2xs text-faint">
                    {patch.agentKey} · {patch.reason}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void post(`/api/runs/${runId}/patches/${patch.id}`, { decision: "applied" }, patch.id)
                    }
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void post(`/api/runs/${runId}/patches/${patch.id}`, { decision: "rejected" }, patch.id)
                    }
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
