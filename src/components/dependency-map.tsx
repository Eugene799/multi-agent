import { PHASES } from "@/config/app";
import { providerLabel } from "@/config/providers";
import type { RunAgentRecord } from "@/core/types";
import { statusDotColor, agentStatusTone } from "@/lib/status";

/**
 * Phase-ordered dependency ladder. The plan's contract is that every phase
 * consumes the previous phase's output, so the spine runs left to right and
 * each agent hangs from its phase node.
 */
export function DependencyMap({ agents }: { agents: RunAgentRecord[] }) {
  const byPhase = PHASES.map((phase) => ({
    phase,
    agents: agents.filter((agent) => agent.phase === phase.key),
  }));

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[820px] p-4">
        <div className="flex items-stretch">
          {byPhase.map(({ phase, agents: phaseAgents }, index) => (
            <div key={phase.key} className="flex min-w-0 flex-1 items-stretch">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="num text-2xs text-accent">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="num text-2xs text-faint">{phaseAgents.length}</span>
                </div>
                <p className="mt-1 font-display text-[11px] uppercase tracking-[0.12em] text-text">
                  {phase.label}
                </p>
                <div className="mt-2 h-1 w-full bg-surface-3">
                  <div
                    className="h-full bg-accent/60"
                    style={{ width: phaseAgents.length === 0 ? "0%" : "100%" }}
                  />
                </div>
                <ul className="mt-3 space-y-1.5 border-l border-border-strong pl-3">
                  {phaseAgents.length === 0 ? (
                    <li className="text-2xs text-faint">not staffed</li>
                  ) : (
                    phaseAgents.map((agent) => {
                      const tone = agentStatusTone(agent.status);
                      return (
                        <li key={agent.agentKey} className="relative min-w-0">
                          <span
                            className="absolute -left-[17px] top-2 h-1.5 w-1.5 rounded-full"
                            style={{ background: statusDotColor(tone) }}
                            aria-hidden="true"
                          />
                          <span className="block truncate font-mono text-[11px] text-text">
                            {agent.name}
                          </span>
                          <span className="block truncate text-[10px] text-faint">
                            {agent.status} ·{" "}
                            {agent.model
                              ? `${agent.provider ? `${providerLabel(agent.provider)} ` : ""}${agent.model}`
                              : agent.modelTier}
                          </span>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
              {index < byPhase.length - 1 ? (
                <div className="flex w-6 items-start justify-center pt-6" aria-hidden="true">
                  <span className="font-mono text-sm text-border-strong">›</span>
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <p className="mt-3 border-t border-border pt-2 text-2xs text-faint">
          Phase order is the dependency spine: each phase consumes the previous one&apos;s output.
          Agent-level edges are drawn once the executor reports them.
        </p>
      </div>
    </div>
  );
}
