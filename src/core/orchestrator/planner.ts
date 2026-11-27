import { AGENTS } from "@/config/agents";
import { PHASE_ORDER, LIMITS, projectKindLabel, type ProjectKind } from "@/config/app";
import type { AgentDefinition, PlannedAgent, RunPlan } from "@/core/types";

export type PlannerOptions = {
  maxAgents?: number;
};

function matchesTrigger(prompt: string, trigger: string): boolean {
  return prompt.toLowerCase().includes(trigger);
}

/**
 * Deterministic agent selection. The same prompt and kind always produce the
 * same plan, so a run can be explained and replayed months later.
 */
export function planRun(
  input: { prompt: string; projectKind: ProjectKind },
  options: PlannerOptions = {},
): RunPlan {
  const prompt = input.prompt.trim();
  const kind = input.projectKind;
  const label = projectKindLabel(kind).toLowerCase();
  const maxAgents = clamp(options.maxAgents ?? AGENTS.length, 1, 16);

  const scored: Array<{ agent: AgentDefinition; reason: string; required: boolean }> = [];

  for (const agent of AGENTS) {
    const required = agent.requiredFor.includes(kind);
    const active = agent.activeFor.includes(kind) || required;
    const triggered = agent.triggers.filter((trigger) => matchesTrigger(prompt, trigger));

    if (!active && triggered.length === 0) continue;

    let reason: string;
    if (required) {
      reason = `Required for every ${label} build`;
    } else if (active && triggered.length > 0) {
      reason = `Standard for ${label} builds · your prompt says “${triggered[0]}”`;
    } else if (active) {
      reason = `Standard for ${label} builds`;
    } else {
      reason = `Triggered by “${triggered[0]}” in your prompt`;
    }

    scored.push({ agent, reason, required });
  }

  // Trim by priority when the roster for this prompt exceeds the cap.
  let selected = scored;
  if (selected.length > maxAgents) {
    const ordered = [...selected].sort(
      (a, b) =>
        Number(b.required) - Number(a.required) ||
        b.agent.priority - a.agent.priority ||
        a.agent.key.localeCompare(b.agent.key),
    );
    selected = ordered.slice(0, maxAgents);
  }

  const agents: PlannedAgent[] = selected
    .sort(
      (a, b) =>
        PHASE_ORDER[a.agent.phase] - PHASE_ORDER[b.agent.phase] ||
        b.agent.priority - a.agent.priority ||
        a.agent.key.localeCompare(b.agent.key),
    )
    .map(({ agent, reason }) => ({ key: agent.key, reason, priority: agent.priority }));

  return {
    title: deriveTitle(prompt),
    projectKind: kind,
    plannerVersion: "planner-v1",
    agents,
  };
}

/** Human title from a prompt: first sentence, stripped of build preamble. */
export function deriveTitle(prompt: string): string {
  const firstSentence = prompt
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s|\n/)[0]
    ?.trim() ?? "";

  const withoutPreamble = firstSentence
    .replace(/^(please\s+)?(build|create|make|design|launch|develop)\s+(me\s+)?(a|an|the)?\s*/i, "")
    .replace(/^(i\s+(want|need)\s+(a|an|the)?\s*)/i, "")
    .trim();

  const text = (withoutPreamble || firstSentence || "Untitled build").replace(/[.,;:]+$/, "");
  const title = text.charAt(0).toUpperCase() + text.slice(1);

  if (title.length <= LIMITS.titleMax) return title;
  const cut = title.slice(0, LIMITS.titleMax);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
