import { APP } from "@/config/app";
import { AGENTS } from "@/config/agents";
import { Glyph } from "@/components/glyph";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border">
      <div className="shell flex flex-col gap-3 py-6 text-xs text-faint md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <Glyph size={14} />
          <span className="font-display tracking-[0.22em] text-muted">{APP.wordmark}</span>
          <span className="text-faint">
            {AGENTS.length} specialists · one plan per prompt
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="num">v{APP.version}</span>
          <span>{APP.phaseLabel}</span>
          <span>Execution wires up in Phase 2</span>
        </div>
      </div>
    </footer>
  );
}
