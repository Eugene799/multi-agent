import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  intro,
  actions,
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-border pb-6 md:pb-7">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 max-w-2xl">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="display mt-2 text-[clamp(1.65rem,4vw,2.5rem)] text-heading">
            {title}
          </h1>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {intro ? <div className="max-w-2xl text-md text-muted">{intro}</div> : null}
    </header>
  );
}

export function Section({
  title,
  code,
  actions,
  children,
  className = "",
  bodyClassName = "",
  as: Tag = "section",
}: {
  title: string;
  code?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div";
}) {
  return (
    <Tag className={`panel ${className}`}>
      <div className="panel-head">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="label-mono min-w-0 truncate text-text">{title}</h2>
          {code ? <span className="badge shrink-0">{code}</span> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className={bodyClassName}>{children}</div>
    </Tag>
  );
}

export function EmptyState({
  title,
  message,
  action,
  code = "NO DATA",
}: {
  title: string;
  message: string;
  action?: { href: string; label: string } | ReactNode;
  code?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-10 sm:px-6">
      <span className="badge">{code}</span>
      <p className="font-display text-md text-text">{title}</p>
      <p className="max-w-lg text-sm text-muted">{message}</p>
      {action && typeof action === "object" && "href" in action ? (
        <Link href={action.href} className="btn btn-ghost btn-sm mt-1">
          {action.label}
        </Link>
      ) : (
        action
      )}
    </div>
  );
}

export function ErrorState({
  title = "Something did not answer",
  message,
  action,
}: {
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 px-4 py-8 sm:px-6">
      <span className="badge badge-danger">Error</span>
      <p className="font-display text-md text-text">{title}</p>
      <p className="max-w-xl text-sm text-muted">{message}</p>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent" | "danger";
}) {
  const valueClass =
    tone === "accent"
      ? "text-accent"
      : tone === "danger"
        ? "text-danger"
        : "text-heading";
  return (
    <div className="flex min-w-0 flex-col gap-1 border-l border-border px-4 py-3 first:border-l-0 first:pl-0">
      <span className="label-mono text-faint">{label}</span>
      <span className={`num text-[clamp(1.25rem,2.4vw,1.6rem)] leading-none ${valueClass}`}>
        {value}
      </span>
      {hint ? <span className="text-2xs text-faint">{hint}</span> : null}
    </div>
  );
}
