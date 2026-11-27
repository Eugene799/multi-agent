import type { RunStatus } from "@/core/types";

type StatusTone = "accent" | "warn" | "danger" | "info" | "muted";

export const RUN_STATUS: Record<RunStatus, { label: string; tone: StatusTone; note: string }> = {
  planned: { label: "Planned", tone: "info", note: "Plan accepted, waiting for the engine" },
  queued: { label: "Queued", tone: "info", note: "Agents queued behind the scheduler" },
  running: { label: "Running", tone: "accent", note: "Agents are executing" },
  complete: { label: "Complete", tone: "accent", note: "Build finished and verified" },
  failed: { label: "Failed", tone: "danger", note: "An agent branch exited non-zero" },
  cancelled: { label: "Cancelled", tone: "warn", note: "Stopped by the operator" },
};

export function statusBadgeClass(tone: StatusTone): string {
  if (tone === "accent") return "badge badge-accent";
  if (tone === "danger") return "badge badge-danger";
  if (tone === "warn") return "badge badge-warn";
  if (tone === "info") return "badge badge-info";
  return "badge";
}

export function agentStatusTone(status: string): StatusTone {
  if (status === "complete" || status === "passed") return "accent";
  if (status === "failed") return "danger";
  if (status === "running") return "accent";
  if (status === "cancelled") return "warn";
  if (status === "skipped") return "warn";
  return "muted";
}

export function statusDotColor(tone: StatusTone): string {
  if (tone === "accent") return "var(--color-accent)";
  if (tone === "danger") return "var(--color-danger)";
  if (tone === "warn") return "var(--color-warn)";
  if (tone === "info") return "var(--color-info)";
  return "var(--color-faint)";
}
