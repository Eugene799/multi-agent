import { describe, expect, it } from "vitest";

import { AGENTS } from "@/config/agents";
import {
  assertAcyclic,
  buildTaskSpecs,
  queueView,
  type GraphAgent,
  type TaskSpec,
} from "@/core/engine/graph";

function graphAgents(keys: string[]): GraphAgent[] {
  return keys.map((key) => {
    const agent = AGENTS.find((entry) => entry.key === key);
    if (!agent) throw new Error(`Unknown agent in test: ${key}`);
    return {
      key: agent.key,
      role: agent.role,
      description: agent.description,
      priority: agent.priority,
      phase: agent.phase,
      fileScope: agent.fileScope,
    };
  });
}

describe("task graph", () => {
  it("creates one task per selected agent", () => {
    const specs = buildTaskSpecs(
      { title: "Ship tracker", projectKind: "app" },
      graphAgents(["strategist", "system-architect", "frontend-engineer"]),
    );
    expect(specs).toHaveLength(3);
    expect(specs.map((spec) => spec.taskKey).sort()).toEqual([
      "frontend-engineer",
      "strategist",
      "system-architect",
    ]);
  });

  it("only wires dependencies to tasks that exist in this run", () => {
    const specs = buildTaskSpecs(
      { title: "Landing page", projectKind: "website" },
      graphAgents(["strategist", "ui-designer", "frontend-engineer", "review-repair"]),
    );
    const keys = new Set(specs.map((spec) => spec.taskKey));
    for (const spec of specs) {
      for (const dep of spec.dependsOn) {
        expect(keys.has(dep)).toBe(true);
      }
      expect(spec.dependsOn).not.toContain(spec.taskKey);
    }
  });

  it("never depends on a task that comes later in the phase order", () => {
    const specs = buildTaskSpecs(
      { title: "Store", projectKind: "app" },
      AGENTS.map((agent) => ({
        key: agent.key,
        role: agent.role,
        description: agent.description,
        priority: agent.priority,
        phase: agent.phase,
        fileScope: agent.fileScope,
      })),
    );
    const phaseOf = new Map(specs.map((spec) => [spec.taskKey, spec.phase]));
    const order = ["discovery", "blueprint", "design", "build", "content", "quality", "ship"];
    for (const spec of specs) {
      for (const dep of spec.dependsOn) {
        expect(order.indexOf(phaseOf.get(dep) ?? "ship")).toBeLessThanOrEqual(
          order.indexOf(spec.phase),
        );
      }
    }
  });

  it("is acyclic for the full crew", () => {
    const specs = buildTaskSpecs(
      { title: "Store", projectKind: "business_system" },
      graphAgents(AGENTS.map((agent) => agent.key)),
    );
    expect(() => assertAcyclic(specs)).not.toThrow();
  });

  it("throws on a cycle instead of hanging the scheduler", () => {
    const base: TaskSpec = {
      taskKey: "a",
      agentKey: "strategist",
      title: "a",
      instructions: "",
      priority: 1,
      phase: "discovery",
      dependsOn: [],
      timeoutMs: 1000,
      maxAttempts: 1,
    };
    const cyclic = [
      { ...base, taskKey: "a", dependsOn: ["b"] },
      { ...base, taskKey: "b", dependsOn: ["a"] },
    ];
    expect(() => assertAcyclic(cyclic)).toThrow(/cycle/i);
  });

  it("reports ready, waiting and blocked tasks separately", () => {
    const view = queueView([
      { taskKey: "a", status: "done", dependsOn: [], priority: 1, attempts: 1, maxAttempts: 2 },
      { taskKey: "b", status: "pending", dependsOn: ["a"], priority: 2, attempts: 0, maxAttempts: 2 },
      { taskKey: "c", status: "failed", dependsOn: [], priority: 3, attempts: 2, maxAttempts: 2 },
      { taskKey: "d", status: "pending", dependsOn: ["c"], priority: 4, attempts: 0, maxAttempts: 2 },
      { taskKey: "e", status: "pending", dependsOn: ["b"], priority: 5, attempts: 0, maxAttempts: 2 },
    ]);
    expect(view.ready).toEqual(["b"]);
    expect(view.blocked).toEqual(["d"]);
    expect(view.waiting).toEqual(["e"]);
    expect(view.done).toEqual(["a"]);
  });

  it("orders ready tasks by priority", () => {
    const view = queueView([
      { taskKey: "low", status: "pending", dependsOn: [], priority: 10, attempts: 0, maxAttempts: 1 },
      { taskKey: "high", status: "pending", dependsOn: [], priority: 90, attempts: 0, maxAttempts: 1 },
    ]);
    expect(view.ready).toEqual(["high", "low"]);
  });
});
