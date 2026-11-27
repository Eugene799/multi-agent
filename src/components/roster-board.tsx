"use client";

import { useMemo, useState } from "react";

import { PHASES, phaseLabel } from "@/config/app";
import type { AgentDefinition } from "@/core/types";

export type AgentLoadEntry = {
  assignments: number;
  lastStatus: string | null;
  lastRunTitle: string | null;
  lastRunId: string | null;
};

export function RosterBoard({
  agents,
  load,
  disciplines,
}: {
  agents: AgentDefinition[];
  load: Record<string, AgentLoadEntry>;
  disciplines: string[];
}) {
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState("all");
  const [discipline, setDiscipline] = useState("all");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return agents.filter((agent) => {
      if (phase !== "all" && agent.phase !== phase) return false;
      if (discipline !== "all" && agent.discipline !== discipline) return false;
      if (!needle) return true;
      const haystack = `${agent.name} ${agent.role} ${agent.description} ${agent.capabilities.join(" ")}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [agents, query, phase, discipline]);

  const activeAssignments = Object.values(load).reduce((sum, entry) => sum + entry.assignments, 0);

  return (
    <div className="space-y-4">
      <div className="panel">
        <div className="flex flex-col gap-3 p-4 md:flex-row md:items-end">
          <div className="flex-1">
            <label htmlFor="roster-search" className="label-mono text-faint">
              Find an agent
            </label>
            <input
              id="roster-search"
              type="search"
              className="input mt-1.5"
              placeholder="Name, role or capability"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="md:w-48">
            <label htmlFor="roster-phase" className="label-mono text-faint">
              Phase
            </label>
            <select
              id="roster-phase"
              className="select mt-1.5"
              value={phase}
              onChange={(event) => setPhase(event.target.value)}
            >
              <option value="all">All phases</option>
              {PHASES.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:w-48">
            <label htmlFor="roster-discipline" className="label-mono text-faint">
              Discipline
            </label>
            <select
              id="roster-discipline"
              className="select mt-1.5"
              value={discipline}
              onChange={(event) => setDiscipline(event.target.value)}
            >
              <option value="all">All disciplines</option>
              {disciplines.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-2xs text-faint"
        >
          <span>
            {filtered.length} of {agents.length} agents shown
          </span>
          <span>{activeAssignments} assignments across the six newest runs</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="panel">
          <div className="flex flex-col items-start gap-3 px-4 py-10">
            <span className="badge">NO MATCHES</span>
            <p className="font-display text-md text-text">No agent matches those filters</p>
            <p className="text-sm text-muted">
              Clear the search or widen the phase to see the rest of the roster.
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQuery("");
                setPhase("all");
                setDiscipline("all");
              }}
            >
              Clear filters
            </button>
          </div>
        </div>
      ) : (
        <ul className="grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((agent) => {
            const entry = load[agent.key];
            return (
              <li key={agent.key} className="bg-surface">
                <article className="flex h-full flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-[13px] text-text">{agent.name}</h3>
                      <p className="text-2xs text-accent">{agent.role}</p>
                    </div>
                    <span className="badge">{agent.modelTier}</span>
                  </div>
                  <p className="mt-2 line-clamp-3 text-2xs leading-relaxed text-muted">
                    {agent.description}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
                    <span className="badge">{phaseLabel(agent.phase)}</span>
                    <span className="badge">{agent.discipline}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-2xs text-faint">
                    <span>
                      {entry && entry.assignments > 0
                        ? `${entry.assignments}× assigned · ${entry.lastStatus}`
                        : "idle · never staffed"}
                    </span>
                    {entry?.lastRunId ? (
                      <a href={`/build/${entry.lastRunId}`} className="link-underline text-muted">
                        Last run
                      </a>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
