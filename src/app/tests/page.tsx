import type { Metadata } from "next";

import { EmptyState, ErrorState, PageHeader, Section, Stat } from "@/components/ui";
import { formatClock, formatDate, formatDuration } from "@/lib/format";
import { isUuid } from "@/server/http";
import { listRecentTests, listRuns } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Test results" };

type SearchParams = Promise<{ run?: string }>;

export default async function TestResultsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const runFilter = params.run && isUuid(params.run) ? params.run : undefined;

  let tests: Awaited<ReturnType<typeof listRecentTests>> = [];
  let runs: Awaited<ReturnType<typeof listRuns>> = [];
  let error: string | null = null;

  try {
    [tests, runs] = await Promise.all([listRecentTests(100), listRuns(12)]);
  } catch (loadError) {
    console.error("[tests] load failed", loadError);
    error = "Test reports did not load. Check the database and reload.";
  }

  const selectedRun = runs.find((run) => run.id === runFilter) ?? null;
  const visible = runFilter ? tests.filter((test) => test.runId === runFilter) : tests;
  const counts = visible.reduce<Record<string, number>>((acc, test) => {
    acc[test.status] = (acc[test.status] ?? 0) + 1;
    return acc;
  }, {});
  const totalDuration = visible.reduce((sum, test) => sum + test.durationMs, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`TEST RESULTS · ${visible.length} CASES${selectedRun ? ` · RUN ${selectedRun.id.slice(0, 8).toUpperCase()}` : ""}`}
        title="Verification, reported per case."
        intro="The QA and security agents write their suites back to the run. Failures name the case and the run so a retry can be judged against evidence."
        actions={
          selectedRun ? (
            <a href={`/build/${selectedRun.id}`} className="btn btn-ghost">
              Open workspace
            </a>
          ) : null
        }
      />

      {error ? (
        <div className="panel">
          <ErrorState message={error} action={<a href="/tests" className="btn btn-ghost btn-sm">Reload</a>} />
        </div>
      ) : null}

      {!error ? (
        <section aria-label="Test counts" className="panel">
          <div className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-4">
            <Stat label="Cases" value={String(visible.length)} />
            <Stat label="Passed" value={String(counts.passed ?? 0)} tone="accent" />
            <Stat label="Failed" value={String(counts.failed ?? 0)} tone="danger" />
            <Stat
              label="Runtime"
              value={visible.length === 0 ? "—" : formatDuration(totalDuration)}
              hint={`${counts.skipped ?? 0} skipped`}
            />
          </div>
        </section>
      ) : null}

      {runs.length > 0 ? (
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem] flex-1">
            <label htmlFor="run-filter" className="label-mono text-faint">
              Filter by run
            </label>
            <select
              id="run-filter"
              name="run"
              defaultValue={runFilter ?? ""}
              className="select mt-1.5"
            >
              <option value="">All runs</option>
              {runs.map((run) => (
                <option key={run.id} value={run.id}>
                  {run.title} · {formatDate(run.createdAt).split(",")[0]}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-ghost">
            Apply filter
          </button>
          {runFilter ? (
            <a href="/tests" className="btn btn-ghost">
              Clear
            </a>
          ) : null}
        </form>
      ) : null}

      <Section
        title="Cases"
        code="OUT · 02"
        bodyClassName="overflow-x-auto"
        actions={<span className="badge">{visible.length} reported</span>}
      >
        {visible.length === 0 ? (
          <EmptyState
            code="NO REPORT"
            title={runFilter ? "This run has no test report" : "No test cases recorded yet"}
            message="Verification runs with the executor. Until a build writes suites, this table stays empty rather than showing invented passes."
            action={{ href: "/build/new", label: "Plan a build" }}
          />
        ) : (
          <table className="table-data">
            <thead>
              <tr>
                <th scope="col">Suite</th>
                <th scope="col">Case</th>
                <th scope="col">Status</th>
                <th scope="col" className="hidden sm:table-cell">
                  Duration
                </th>
                <th scope="col" className="hidden md:table-cell">
                  Run
                </th>
                <th scope="col" className="hidden lg:table-cell">
                  Reported
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((test) => (
                <tr key={test.id}>
                  <td className="font-mono text-xs text-muted">{test.suite}</td>
                  <td className="max-w-[28rem] truncate font-mono text-xs text-text">{test.name}</td>
                  <td>
                    <span
                      className={
                        test.status === "passed"
                          ? "badge badge-accent"
                          : test.status === "failed"
                            ? "badge badge-danger"
                            : "badge badge-warn"
                      }
                    >
                      {test.status}
                    </span>
                  </td>
                  <td className="num hidden text-muted sm:table-cell">
                    {formatDuration(test.durationMs)}
                  </td>
                  <td className="hidden max-w-[16rem] truncate text-muted md:table-cell">
                    <a href={`/build/${test.runId}`} className="link-underline">
                      {test.runTitle}
                    </a>
                  </td>
                  <td className="hidden whitespace-nowrap text-2xs text-faint lg:table-cell">
                    {formatDate(test.createdAt).split(",")[0]} · {formatClock(test.createdAt)}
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
