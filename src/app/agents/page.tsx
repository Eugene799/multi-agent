import type { Metadata } from "next";

import { RosterBoard, type AgentLoadEntry } from "@/components/roster-board";
import { PageHeader, Section, Stat } from "@/components/ui";
import { AGENTS, DISCIPLINES } from "@/config/agents";
import { PHASES } from "@/config/app";
import { getAgentLoad } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agent control center" };

export default async function AgentControlPage() {
  let loadRows: Awaited<ReturnType<typeof getAgentLoad>> = [];
  let error: string | null = null;
  try {
    loadRows = await getAgentLoad(6);
  } catch (loadError) {
    console.error("[agents] load failed", loadError);
    error = "Assignment history could not be read. The roster below still reflects the code roster.";
  }

  const load: Record<string, AgentLoadEntry> = {};
  for (const row of loadRows) {
    const entry = (load[row.agentKey] ??= {
      assignments: 0,
      lastStatus: null,
      lastRunTitle: null,
      lastRunId: null,
    });
    entry.assignments += 1;
    if (entry.lastStatus === null) {
      entry.lastStatus = row.status;
      entry.lastRunTitle = row.runTitle;
      entry.lastRunId = row.runId;
    }
  }

  const assignments = Object.values(load).reduce((sum, entry) => sum + entry.assignments, 0);
  const staffed = Object.keys(load).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`CREW · ${AGENTS.length} SPECIALISTS · ${DISCIPLINES.length} DISCIPLINES · ${PHASES.length} PHASES`}
        title="Agent control center."
        intro="Every specialist has one phase, one tier and one narrow job. Plans consume this roster in phase order; the table below shows what each agent was last asked to do."
        actions={
          <a href="/build/new" className="btn btn-primary">
            Plan a build
          </a>
        }
      />

      {error ? (
        <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-2 text-xs text-warn">
          {error}
        </div>
      ) : null}

      <section aria-label="Roster counts" className="panel">
        <div className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-4">
          <Stat label="Roster" value={String(AGENTS.length)} hint="agents defined in code" />
          <Stat label="Disciplines" value={String(DISCIPLINES.length)} hint="engineering, design, growth…" />
          <Stat label="Staffed recently" value={`${staffed}`} hint="unique agents in 6 newest runs" />
          <Stat label="Assignments" value={String(assignments)} hint="agent slots across those runs" />
        </div>
      </section>

      <RosterBoard agents={[...AGENTS]} load={load} disciplines={[...DISCIPLINES]} />

      <Section title="Roster contract" code="STD · 03" bodyClassName="p-4">
        <div className="grid gap-4 text-xs text-muted md:grid-cols-3">
          <p>
            <span className="label-mono mb-1 block text-text">One source of truth</span>
            The roster lives in `src/config/agents.ts` and is synced into Postgres before a plan is
            stored, so a removed agent cannot leak into a new run.
          </p>
          <p>
            <span className="label-mono mb-1 block text-text">Phase discipline</span>
            Explore, blueprint and design always precede build. Quality and ship phases are staffed
            last so verification never runs against a half-built tree.
          </p>
          <p>
            <span className="label-mono mb-1 block text-text">Why recorded</span>
            Each assignment stores the planner&apos;s reason, visible in the build workspace under
            agent progress.
          </p>
        </div>
      </Section>
    </div>
  );
}
