import type { Metadata } from "next";

import { RunStatusPill } from "@/components/run-status";
import { EmptyState, ErrorState, PageHeader, Section } from "@/components/ui";
import { APP, PROJECT_KINDS, type ProjectKind } from "@/config/app";
import type { RunStats, RunStatus } from "@/core/types";
import { formatDate, formatDuration, relativeToNow, truncate } from "@/lib/format";
import { RUN_STATUS } from "@/lib/status";
import { getRunStats, searchRuns } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Build history" };

const STATUS_FILTERS: Array<{ value: RunStatus | "all"; label: string }> = [
  { value: "all", label: "All" },
  ...(Object.keys(RUN_STATUS) as RunStatus[]).map((status) => ({
    value: status,
    label: RUN_STATUS[status].label,
  })),
];

type SearchParams = Promise<{ status?: string; kind?: string }>;

export default async function BuildHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const status = (Object.keys(RUN_STATUS) as string[]).includes(params.status ?? "")
    ? (params.status as RunStatus)
    : undefined;
  const kind = PROJECT_KINDS.some((entry) => entry.value === params.kind)
    ? (params.kind as ProjectKind)
    : undefined;

  let runs: Awaited<ReturnType<typeof searchRuns>> = [];
  let stats: RunStats | null = null;
  let error: string | null = null;

  try {
    [runs, stats] = await Promise.all([searchRuns({ status, projectKind: kind, limit: 50 }), getRunStats()]);
  } catch (loadError) {
    console.error("[runs] load failed", loadError);
    error = "The run ledger did not answer. Check the database and reload this page.";
  }

  function filterHref(next: { status?: string; kind?: string }) {
    const query = new URLSearchParams();
    const nextStatus = "status" in next ? next.status : status;
    const nextKind = "kind" in next ? next.kind : kind;
    if (nextStatus && nextStatus !== "all") query.set("status", nextStatus);
    if (nextKind) query.set("kind", nextKind);
    const suffix = query.toString();
    return suffix ? `/runs?${suffix}` : "/runs";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`BUILD HISTORY · ${stats?.total ?? 0} RUNS · ${stats?.complete ?? 0} COMPLETE`}
        title="Every build, with its crew."
        intro="Plans are stored in Postgres, so a run survives reloads and restarts. Filter by status or project type, then open the workspace to revise it."
        actions={
          <a href="/build/new" className="btn btn-primary">
            New build
          </a>
        }
      />

      {error ? (
        <div className="panel">
          <ErrorState message={error} action={<a href="/runs" className="btn btn-ghost btn-sm">Reload</a>} />
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-3">
          <span className="label-mono text-faint">Status</span>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((filter) => {
              const active = (status ?? "all") === filter.value;
              return (
                <a
                  key={filter.value}
                  href={filterHref({ status: filter.value })}
                  aria-current={active ? "true" : undefined}
                  className={
                    active
                      ? "btn btn-primary btn-sm min-h-8 px-2.5"
                      : "btn btn-ghost btn-sm min-h-8 px-2.5"
                  }
                >
                  {filter.label}
                </a>
              );
            })}
          </div>
          <span className="label-mono ml-auto text-faint">{runs.length} shown</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="label-mono mr-2 text-faint">Type</span>
          <a
            href={filterHref({ kind: "" })}
            className={!kind ? "link-underline text-xs text-accent" : "link-underline text-xs text-muted"}
          >
            All types
          </a>
          {PROJECT_KINDS.map((entry) => (
            <a
              key={entry.value}
              href={filterHref({ kind: entry.value })}
              className={
                kind === entry.value
                  ? "link-underline ml-3 text-xs text-accent"
                  : "link-underline ml-3 text-xs text-muted"
              }
            >
              {entry.label}
            </a>
          ))}
        </div>
      </div>

      <Section
        title="Runs"
        code="OPS · 03"
        bodyClassName="overflow-x-auto"
        actions={<span className="badge">{APP.plannerVersion}</span>}
      >
        {runs.length === 0 ? (
          <EmptyState
            code={status || kind ? "NO MATCHES" : "NO RUNS"}
            title={status || kind ? "Nothing matches this filter" : "No builds recorded yet"}
            message={
              status || kind
                ? "Clear the filters to see every run, or plan a build that fits this slice."
                : "Submit a brief and the planner assigns a phase-ordered crew in under a second."
            }
            action={
              status || kind
                ? { href: "/runs", label: "Clear filters" }
                : { href: "/build/new", label: "Plan the first build" }
            }
          />
        ) : (
          <table className="table-data">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col" className="hidden sm:table-cell">
                  Type
                </th>
                <th scope="col">Status</th>
                <th scope="col" className="hidden md:table-cell">
                  Crew
                </th>
                <th scope="col" className="hidden md:table-cell">
                  Duration
                </th>
                <th scope="col" className="hidden lg:table-cell">
                  Opened
                </th>
                <th scope="col" className="text-right">
                  Workspace
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td className="max-w-[24rem]">
                    <p className="truncate font-display text-[13px] text-text">{run.title}</p>
                    <p className="text-2xs text-faint">{truncate(run.prompt, 88)}</p>
                  </td>
                  <td className="hidden text-muted sm:table-cell">
                    {PROJECT_KINDS.find((entry) => entry.value === run.projectKind)?.label ??
                      run.projectKind}
                  </td>
                  <td>
                    <RunStatusPill status={run.status} />
                  </td>
                  <td className="num hidden text-muted md:table-cell">{run.agentCount}</td>
                  <td className="num hidden text-muted md:table-cell">
                    {formatDuration(run.durationMs)}
                  </td>
                  <td className="hidden whitespace-nowrap text-2xs text-faint lg:table-cell">
                    {formatDate(run.createdAt)}
                    <span className="ml-2 opacity-70">· {relativeToNow(run.createdAt)}</span>
                  </td>
                  <td className="text-right">
                    <a href={`/build/${run.id}`} className="link-underline text-xs text-accent">
                      Open
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
