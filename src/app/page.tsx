import { RunStatusPill } from "@/components/run-status";
import { EmptyState, ErrorState, PageHeader, Section, Stat } from "@/components/ui";
import { AGENTS } from "@/config/agents";
import { APP, PHASES, projectKindLabel, type ProjectKind } from "@/config/app";
import { hasProviderKey } from "@/config/env";
import { PROVIDER_IDS, PROVIDER_META } from "@/config/providers";
import type { RunStats } from "@/core/types";
import { formatBytes, formatDate, formatDuration, relativeToNow, truncate } from "@/lib/format";
import {
  getAgentActivity,
  getRunStats,
  listRecentArtifacts,
  listRuns,
} from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

const EMPTY_STATS: RunStats = {
  total: 0,
  planned: 0,
  running: 0,
  complete: 0,
  failed: 0,
  cancelled: 0,
  avgDurationMs: null,
  successRate: null,
};

export default async function DashboardPage() {
  let stats = EMPTY_STATS;
  let runs: Awaited<ReturnType<typeof listRuns>> = [];
  let activity: Awaited<ReturnType<typeof getAgentActivity>> = [];
  let artifacts: Awaited<ReturnType<typeof listRecentArtifacts>> = [];
  let dbError: string | null = null;

  try {
    [stats, runs, activity, artifacts] = await Promise.all([
      getRunStats(),
      listRuns(6),
      getAgentActivity(6),
      listRecentArtifacts(6),
    ]);
  } catch (error) {
    console.error("[dashboard] data load failed", error);
    dbError = "The run ledger did not answer. Check the database and reload this board.";
  }

  const phaseTotals = PHASES.map((phase) => {
    const rows = activity.filter((row) => row.phase === phase.key);
    const counts = rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = (acc[row.status] ?? 0) + Number(row.count);
      return acc;
    }, {});
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    return { ...phase, counts, total };
  });

  const providers = PROVIDER_IDS.map((id) => ({
    name: PROVIDER_META[id].label,
    ready: hasProviderKey(id),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`BUILD BOARD · ${formatDate(new Date().toISOString())} UTC · ${stats.total} RUNS`}
        title="One prompt, sixteen specialists, one build."
        intro={
          <>
            Every plan Hexade accepts lands here with its crew, status and duration.
            {APP.maxAgentsDefault > 0
              ? ` Up to ${APP.maxAgentsDefault} specialists are assigned per run from a roster of ${AGENTS.length}.`
              : ""}
          </>
        }
        actions={
          <a href="/build/new" className="btn btn-primary">
            New build
          </a>
        }
      />

      {dbError ? (
        <div className="panel">
          <ErrorState message={dbError} action={<ReloadLink />} />
        </div>
      ) : null}

      <section aria-label="Build counts" className="panel">
        <div className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Builds" value={String(stats.total)} hint={`${stats.planned} planned`} />
          <Stat
            label="Complete"
            value={String(stats.complete)}
            hint="exit 0 across the crew"
            tone="accent"
          />
          <Stat label="Failed" value={String(stats.failed)} hint="needs a retry" tone="danger" />
          <Stat
            label="Avg duration"
            value={formatDuration(stats.avgDurationMs)}
            hint={stats.avgDurationMs === null ? "no finished build yet" : "finished builds"}
          />
          <Stat
            label="Success rate"
            value={stats.successRate === null ? "—" : `${stats.successRate}%`}
            hint={stats.successRate === null ? "awaiting first result" : "complete / finished"}
          />
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-12">
        <Section
          title="Recent projects"
          code="OPS · 01"
          className="xl:col-span-8"
          bodyClassName="overflow-x-auto"
        >
          {runs.length === 0 ? (
            <EmptyState
              code="NO RUNS"
              title="No builds yet"
              message="A build starts from one prompt. Describing the product is enough — the planner picks the crew and the phase order."
              action={{ href: "/build/new", label: "Start the first build" }}
            />
          ) : (
            <table className="table-data">
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col" className="hidden sm:table-cell">
                    Kind
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col" className="hidden md:table-cell">
                    Crew
                  </th>
                  <th scope="col" className="hidden md:table-cell">
                    Duration
                  </th>
                  <th scope="col" className="text-right">
                    Opened
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="max-w-[22rem]">
                      <a
                        href={`/build/${run.id}`}
                        className="link-underline font-display text-[13px] text-text"
                      >
                        {truncate(run.title, 52)}
                      </a>
                      <p className="mt-0.5 text-2xs text-faint">
                        {truncate(run.prompt, 74)}
                      </p>
                    </td>
                    <td className="hidden text-muted sm:table-cell">
                      {projectKindLabel(run.projectKind as ProjectKind)}
                    </td>
                    <td>
                      <RunStatusPill status={run.status} />
                    </td>
                    <td className="num hidden text-muted md:table-cell">{run.agentCount}</td>
                    <td className="num hidden text-muted md:table-cell">
                      {formatDuration(run.durationMs)}
                    </td>
                    <td className="whitespace-nowrap text-right text-2xs text-faint">
                      {relativeToNow(run.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <div className="space-y-4 xl:col-span-4">
          <Section title="Agent activity" code="STD · 01" bodyClassName="p-4">
            {phaseTotals.every((phase) => phase.total === 0) ? (
              <p className="py-4 text-sm text-muted">
                No agents assigned yet. Plan a build and this rail fills with the crew by phase.
              </p>
            ) : (
              <ul className="space-y-3">
                {phaseTotals.map((phase) => (
                  <li key={phase.key}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-display text-[12px] text-text">{phase.label}</span>
                      <span className="num text-2xs text-faint">
                        {phase.total === 0 ? "—" : `${phase.total} agents`}
                      </span>
                    </div>
                    <div className="meter mt-1.5" aria-hidden="true">
                      <span
                        style={{
                          width: `${phase.total === 0 ? 0 : Math.min(100, (phase.total / Math.max(1, AGENTS.length)) * 100 * 2)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-2xs text-faint">
                      {phase.total === 0
                        ? "no assignments"
                        : Object.entries(phase.counts)
                            .map(([status, count]) => `${count} ${status}`)
                            .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Recent artifacts" code="OUT · 01" bodyClassName="">
            {artifacts.length === 0 ? (
              <EmptyState
                code="NO FILES"
                title="No files written yet"
                message="A run's workspace tree and diffs appear here once the executor writes them. Plans alone do not produce files."
                action={{ href: "/files", label: "Open project files" }}
              />
            ) : (
              <ul className="divide-y divide-border">
                {artifacts.map((artifact) => (
                  <li key={artifact.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-text">{artifact.path}</p>
                      <p className="text-2xs text-faint">
                        {truncate(artifact.runTitle, 32)} · {formatBytes(artifact.bytes)}
                      </p>
                    </div>
                    <span className="num text-2xs text-faint">
                      {relativeToNow(artifact.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Engine status" code="ENG · 00" bodyClassName="p-4">
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Planner</span>
                <span className="badge badge-accent">online</span>
              </li>
              {providers.map((provider) => (
                <li key={provider.name} className="flex items-center justify-between gap-3">
                  <span className="text-muted">{provider.name} key</span>
                  <span className={provider.ready ? "badge badge-accent" : "badge badge-warn"}>
                    {provider.ready ? "configured" : "missing"}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Executor</span>
                <span className="badge">phase 2</span>
              </li>
            </ul>
            <p className="mt-3 border-t border-border pt-3 text-2xs leading-relaxed text-faint">
              Runs are planned and stored now. Execution, streaming logs and cost accounting arrive
              with the engine in Phase 2.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}

function ReloadLink() {
  return (
    <a href="/" className="btn btn-ghost btn-sm">
      Reload board
    </a>
  );
}
