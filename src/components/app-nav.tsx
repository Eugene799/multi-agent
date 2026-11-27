"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { NAV_ITEMS, NAV_SECTIONS, isActivePath } from "@/config/nav";

export function AppNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const activeItem = NAV_ITEMS.find((item) => isActivePath(pathname, item.href));

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3 border-b border-border py-2 lg:hidden">
        <span className="label-mono truncate text-muted">
          {activeItem ? `▸ ${activeItem.label}` : "▸ Workspace"}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Close menu" : "Sections"}
        </button>
      </div>

      <div
        id={menuId}
        className={`${open ? "block" : "hidden"} border-b border-border py-2 lg:block lg:border-b-0 lg:py-0`}
      >
        <div className="lg:sticky lg:top-[57px] lg:max-h-[calc(100vh-57px)] lg:overflow-y-auto lg:border-r lg:border-border lg:py-6 lg:pr-4">
          <nav aria-label="Sections" className="space-y-4 lg:space-y-6">
            {NAV_SECTIONS.map((section) => (
              <div key={section.label}>
                <p className="eyebrow mb-2 px-3 text-faint">
                  {section.code} · {section.label}
                </p>
                <ul className="grid grid-cols-2 gap-x-4 lg:block lg:space-y-0.5">
                  {section.items.map((item) => {
                    const active = isActivePath(pathname, item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={`group flex min-h-11 items-center justify-between gap-2 border-l-2 px-3 font-display text-[12.5px] transition-colors duration-150 ${
                            active
                              ? "border-accent bg-surface-2 text-text"
                              : "border-transparent text-muted hover:border-border-strong hover:text-text"
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span
                            className={`num text-[10px] ${active ? "text-accent" : "text-faint"}`}
                          >
                            {item.code}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
          <div className="mt-8 hidden border-t border-border px-3 pt-4 lg:block">
            <p className="label-mono text-faint">Engine</p>
            <p className="mt-2 flex items-center gap-2 text-xs text-muted">
              <span className="dot" style={{ color: "var(--color-warn)" }} aria-hidden="true" />
              Planner online · Ollama Cloud wired
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
