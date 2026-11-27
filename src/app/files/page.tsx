import type { Metadata } from "next";

import { RunStatusPill } from "@/components/run-status";
import { EmptyState, ErrorState, PageHeader, Section, Stat } from "@/components/ui";
import { APP } from "@/config/app";
import { formatBytes, formatDate, relativeToNow } from "@/lib/format";
import { isUuid } from "@/server/http";
import { listArtifacts, listRuns } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Project files" };

type SearchParams = Promise<{ run?: string }>;

type TreeNode = {
  name: string;
  children: Map<string, TreeNode>;
  file?: { path: string; bytes: number; kind: string };
};

function buildTree(paths: Array<{ path: string; bytes: number; kind: string }>): TreeNode {
  const root: TreeNode = { name: "/", children: new Map() };
  for (const file of paths) {
    const parts = file.path.split("/").filter(Boolean);
    let node = root;
    parts.forEach((part, index) => {
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, children: new Map() };
        node.children.set(part, child);
      }
      if (index === parts.length - 1) child.file = file;
      node = child;
    });
  }
  return root;
}

function TreeList({ node, depth = 0 }: { node: TreeNode; depth?: number }) {
  const entries = [...node.children.values()].sort((a, b) => {
    const aDir = a.children.size > 0;
    const bDir = b.children.size > 0;
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <ul className={depth === 0 ? "min-w-0" : "min-w-0 border-l border-border pl-3 sm:pl-4"}>
      {entries.map((child) =>
        child.children.size > 0 ? (
          <li key={`${depth}-${child.name}`} className="min-w-0 py-2">
            <p className="flex min-w-0 items-center gap-2 font-mono text-xs leading-6 text-muted">
              <span className="text-faint" aria-hidden="true">
                ▾
              </span>
              <span className="truncate">{child.name}/</span>
            </p>
            <TreeList node={child} depth={depth + 1} />
          </li>
        ) : (
          <li
            key={`${depth}-${child.name}`}
            className="flex items-center justify-between gap-3 py-2 font-mono text-xs leading-6"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="text-faint" aria-hidden="true">
                ·
              </span>
              <span className="truncate text-text">{child.name}</span>
            </span>
            <span className="num shrink-0 text-2xs text-faint">
              {formatBytes(child.file?.bytes ?? 0)}
            </span>
          </li>
        ),
      )}
    </ul>
  );
}

export default async function ProjectFilesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const requested = params.run && isUuid(params.run) ? params.run : undefined;

  let runs: Awaited<ReturnType<typeof listRuns>> = [];
  let artifacts: Awaited<ReturnType<typeof listArtifacts>> = [];
  let error: string | null = null;

  try {
    runs = await listRuns(12);
    const selectedId = requested ?? runs[0]?.id;
    if (selectedId) artifacts = await listArtifacts(selectedId);
  } catch (loadError) {
    console.error("[files] load failed", loadError);
    error = "The workspace store did not answer. Check the database and reload.";
  }

  const selected = runs.find((run) => run.id === requested) ?? runs[0] ?? null;
  const tree = buildTree(artifacts);
  const totalBytes = artifacts.reduce((sum, artifact) => sum + artifact.bytes, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`PROJECT FILES · ${artifacts.length} ARTIFACTS${selected ? ` · RUN ${selected.id.slice(0, 8).toUpperCase()}` : ""}`}
        title="The workspace tree, per run."
        intro="Generated source lives with the run that wrote it. Select a run to inspect its tree; the content of each artifact is stored alongside it."
        actions={
          selected ? (
            <a href={`/build/${selected.id}`} className="btn btn-ghost">
              Open workspace
            </a>
          ) : null
        }
      />

      {error ? (
        <div className="panel">
          <ErrorState message={error} action={<a href="/files" className="btn btn-ghost btn-sm">Reload</a>} />
        </div>
      ) : null}

      {runs.length === 0 && !error ? (
        <div className="panel">
          <EmptyState
            code="NO RUNS"
            title="No workspace to inspect"
            message="A workspace exists only after a build writes files. Plan a build first; the tree appears here once the executor reports it."
            action={{ href: "/build/new", label: "Plan a build" }}
          />
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-12">
          <Section
            title="Runs"
            code="OPS · 03"
            className="min-w-0 xl:col-span-4"
            bodyClassName=""
          >
            <ul className="divide-y divide-border">
              {runs.map((run) => {
                const active = selected?.id === run.id;
                return (
                  <li key={run.id}>
                    <a
                      href={`/files?run=${run.id}`}
                      aria-current={active ? "true" : undefined}
                      className={`block px-4 py-3 transition-colors duration-150 ${
                        active ? "bg-surface-2" : "hover:bg-surface-2/60"
                      }`}
                    >
                      <p className="truncate font-display text-[12.5px] text-text">{run.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <RunStatusPill status={run.status} />
                        <span className="num text-2xs text-faint">{run.agentCount} agents</span>
                        <span className="text-2xs text-faint">{relativeToNow(run.createdAt)}</span>
                      </div>
                    </a>
                  </li>
                );
              })}
            </ul>
          </Section>

          <div className="min-w-0 space-y-4 xl:col-span-8">
            <section aria-label="Workspace counts" className="panel">
              <div className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-4">
                <Stat label="Files" value={String(artifacts.length)} />
                <Stat label="Size" value={formatBytes(totalBytes)} />
                <Stat label="Crew" value={String(selected?.agentCount ?? 0)} />
                <Stat
                  label="Opened"
                  value={selected ? (formatDate(selected.createdAt).split(",")[0] ?? "—") : "—"}
                  hint={selected ? selected.projectKind : undefined}
                />
              </div>
            </section>

            <Section
              title={selected ? `Tree · ${selected.title}` : "Workspace tree"}
              code="OUT · 01"
              actions={<span className="badge">{APP.phaseLabel}</span>}
              bodyClassName=""
            >
              {artifacts.length === 0 ? (
                <EmptyState
                  code="NO FILES"
                  title="This run has not written files"
                  message="Plans store intent, not source. Workspace artifacts appear here once agents write them; this run has not written any yet."
                  action={{ href: "/build/new", label: "Plan another build" }}
                />
              ) : (
                <div className="min-w-0 overflow-x-auto p-4">
                  <TreeList node={tree} />
                </div>
              )}
            </Section>

            <Section title="Diff view" code="OUT · 04" bodyClassName="">
              <EmptyState
                code="NOT BUILT"
                title="Diff view is not built yet"
                message="Artifact snapshots are stored with a checksum; the side-by-side diff against the previous run revision is not built yet."
              />
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}
