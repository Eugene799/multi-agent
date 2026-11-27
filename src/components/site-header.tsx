import Link from "next/link";

import { APP } from "@/config/app";
import { Glyph } from "@/components/glyph";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-[#0c1116e6] backdrop-blur-md">
      <div className="shell flex h-14 items-center justify-between gap-4">
        <Link href="/" className="flex min-w-0 items-center gap-3" aria-label={`${APP.name} — dashboard`}>
          <Glyph size={18} />
          <span className="font-display text-[13px] font-semibold text-heading">
            {APP.wordmark}
          </span>
          <span className="hidden truncate border-l border-border pl-3 text-xs text-faint 2xl:inline">
            Multi-agent build instrument
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-2 text-2xs text-faint md:flex">
            <span
              className="dot"
              style={{ color: "var(--color-accent)" }}
              aria-hidden="true"
            />
            PLAN ENGINE · ONLINE
          </span>
          <span className="badge hidden sm:inline-flex">{APP.phaseLabel}</span>
          <Link href="/build/new" className="btn btn-primary btn-sm min-h-11 px-3">
            New build
          </Link>
        </div>
      </div>
    </header>
  );
}
