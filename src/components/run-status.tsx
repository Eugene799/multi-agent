import { RUN_STATUS, statusBadgeClass } from "@/lib/status";
import type { RunStatus } from "@/core/types";

export function RunStatusPill({ status }: { status: RunStatus }) {
  const meta = RUN_STATUS[status] ?? RUN_STATUS.planned;
  return (
    <span className={statusBadgeClass(meta.tone)} title={meta.note}>
      <span className="dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
}
