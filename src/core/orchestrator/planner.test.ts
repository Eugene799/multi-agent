import { describe, expect, it } from "vitest";

import { AGENTS } from "@/config/agents";
import { PHASE_ORDER, PROJECT_KIND_VALUES, type ProjectKind } from "@/config/app";
import { deriveTitle, planRun } from "@/core/orchestrator/planner";

const BRIEF =
  "A subscription tracker for freelancers with invoices, recurring clients and monthly revenue charts";

describe("planRun", () => {
  it("is deterministic for the same prompt and kind", () => {
    const first = planRun({ prompt: BRIEF, projectKind: "app" });
    const second = planRun({ prompt: BRIEF, projectKind: "app" });
    expect(second).toEqual(first);
  });

  it("never assigns more than the cap and always assigns someone", () => {
    for (const kind of PROJECT_KIND_VALUES) {
      const plan = planRun({ prompt: BRIEF, projectKind: kind }, { maxAgents: 16 });
      expect(plan.agents.length).toBeGreaterThan(0);
      expect(plan.agents.length).toBeLessThanOrEqual(16);
    }
  });

  it("keeps required agents when the crew is trimmed", () => {
    const plan = planRun({ prompt: BRIEF, projectKind: "app" }, { maxAgents: 6 });
    const keys = plan.agents.map((agent) => agent.key);
    expect(plan.agents).toHaveLength(6);
    expect(keys).toContain("strategist");
    expect(keys).toContain("frontend-engineer");
  });

  it("includes strategy, architecture and build for an app", () => {
    const keys = planRun({ prompt: BRIEF, projectKind: "app" }).agents.map((agent) => agent.key);
    expect(keys).toContain("strategist");
    expect(keys).toContain("system-architect");
    expect(keys).toContain("backend-engineer");
    expect(keys).toContain("data-engineer");
  });

  it("pulls a specialist in from a prompt trigger", () => {
    const plain = planRun({ prompt: BRIEF, projectKind: "app" }).agents.map((a) => a.key);
    expect(plain).not.toContain("seo-specialist");

    const seoBrief = `${BRIEF} and it must rank well for organic search keywords`;
    const withSeo = planRun({ prompt: seoBrief, projectKind: "app" }).agents;
    expect(withSeo.map((agent) => agent.key)).toContain("seo-specialist");
    expect(withSeo.find((agent) => agent.key === "seo-specialist")?.reason).toMatch(/seo|search|keyword/);
  });

  it("does not drag unrelated specialists into a funnel", () => {
    const keys = planRun({ prompt: "A waitlist funnel for a pottery course", projectKind: "funnel" }).agents.map(
      (agent) => agent.key,
    );
    expect(keys).not.toContain("performance-engineer");
    expect(keys).toContain("copywriter");
    expect(keys).toContain("seo-specialist");
  });

  it("orders the ladder by phase, then priority", () => {
    const plan = planRun({ prompt: BRIEF, projectKind: "business_system" });
    const phases = plan.agents.map(
      (agent) => AGENTS.find((entry) => entry.key === agent.key)!.phase,
    );
    const indices = phases.map((phase) => PHASE_ORDER[phase]);
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
  });

  it("respects a crew size below the roster size", () => {
    const plan = planRun({ prompt: BRIEF, projectKind: "website" }, { maxAgents: 4 });
    expect(plan.agents).toHaveLength(4);
  });

  it("sets the planner version on every plan", () => {
    expect(planRun({ prompt: BRIEF, projectKind: "blog" }).plannerVersion).toBe("planner-v1");
  });
});

describe("deriveTitle", () => {
  it("strips the build preamble", () => {
    expect(deriveTitle("Build me a subscription tracker for freelancers")).toBe(
      "Subscription tracker for freelancers",
    );
  });

  it("uses the first sentence only", () => {
    expect(deriveTitle("A tracking app for climbers. It needs grades and logs.")).toBe(
      "A tracking app for climbers",
    );
  });

  it("falls back for empty prompts", () => {
    expect(deriveTitle("   ")).toBe("Untitled build");
  });

  it("truncates long titles on a word boundary", () => {
    const title = deriveTitle("x".repeat(10) + " " + "word ".repeat(40));
    expect(title.length).toBeLessThanOrEqual(91);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("roster", () => {
  it("has unique keys and valid phases", () => {
    const keys = AGENTS.map((agent) => agent.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const agent of AGENTS) {
      expect(PHASE_ORDER[agent.phase]).toBeGreaterThanOrEqual(0);
      expect(agent.capabilities.length).toBeGreaterThan(0);
    }
  });

  it("never needs more than 16 required agents for any kind", () => {
    for (const kind of PROJECT_KIND_VALUES as ProjectKind[]) {
      const required = AGENTS.filter((agent) => agent.requiredFor.includes(kind));
      expect(required.length).toBeLessThanOrEqual(16);
    }
  });
});
