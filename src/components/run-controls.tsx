"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Action = "cancel" | "retry";

export function RunControls({
  runId,
  canCancel,
  canRetry,
}: {
  runId: string;
  canCancel: boolean;
  canRetry: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<"ok" | "error" | "info">("info");

  async function act(action: Action) {
    setPending(action);
    setMessage(null);
    try {
      const response = await fetch(`/api/runs/${runId}/${action}`, { method: "POST" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setTone("error");
        setMessage(payload?.error?.message ?? `Could not ${action} this run.`);
        return;
      }
      setTone("ok");
      setMessage(
        action === "cancel"
          ? "Run cancelled. The crew is released; retry re-queues the same plan."
          : "Run re-queued. Every agent reset to queued.",
      );
      router.refresh();
    } catch {
      setTone("error");
      setMessage("The server did not answer. Check it is running, then try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-2 md:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {canRetry ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => act("retry")}
            disabled={pending !== null}
          >
            {pending === "retry" ? "Re-queueing…" : "Retry build"}
          </button>
        ) : null}
        {canCancel ? (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => act("cancel")}
            disabled={pending !== null}
          >
            {pending === "cancel" ? "Cancelling…" : "Cancel build"}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => router.refresh()}
          disabled={pending !== null}
        >
          Refresh
        </button>
        <a href="/runs" className="btn btn-ghost">
          All builds
        </a>
      </div>
      <p
        role="status"
        aria-live="polite"
        className={`min-h-[1rem] max-w-sm text-right text-2xs ${
          tone === "error" ? "text-danger" : tone === "ok" ? "text-accent" : "text-faint"
        }`}
      >
        {message ?? ""}
      </p>
    </div>
  );
}
