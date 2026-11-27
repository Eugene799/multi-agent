import type { Phase } from "@/config/app";

/**
 * Turns a run plan into a task graph: one task per selected agent, with the
 * dependencies that make the build coherent. Edges only ever point at tasks in
 * the same or an earlier phase, so the graph is acyclic by construction — and
 * `assertAcyclic` proves it before anything is executed.
 */

export type GraphAgent = {
  key: string;
  role: string;
  description: string;
  priority: number;
  phase: Phase;
  fileScope: string[];
};

export type GraphRun = { title: string; projectKind: string };

export type TaskSpec = {
  taskKey: string;
  agentKey: string;
  title: string;
  instructions: string;
  priority: number;
  phase: Phase;
  dependsOn: string[];
  timeoutMs: number;
  maxAttempts: number;
};

/** Who must finish before this agent can start. Filtered to the selected crew. */
export const DEPENDS_ON: Record<string, string[]> = {
  strategist: [],
  "user-researcher": ["strategist"],
  "system-architect": ["strategist", "user-researcher"],
  "ui-designer": ["strategist", "system-architect"],
  copywriter: ["strategist", "user-researcher"],
  "seo-specialist": ["strategist", "copywriter"],
  "data-engineer": ["system-architect"],
  "backend-engineer": ["system-architect", "data-engineer"],
  "auth-engineer": ["system-architect", "backend-engineer"],
  "integration-engineer": ["system-architect", "backend-engineer"],
  "frontend-engineer": ["system-architect", "ui-designer"],
  "qa-engineer": ["frontend-engineer", "backend-engineer"],
  "security-reviewer": ["backend-engineer", "auth-engineer"],
  "performance-engineer": ["frontend-engineer", "backend-engineer"],
  "devops-engineer": ["backend-engineer", "frontend-engineer"],
  "review-repair": [
    "strategist",
    "system-architect",
    "ui-designer",
    "frontend-engineer",
    "backend-engineer",
    "data-engineer",
    "copywriter",
    "qa-engineer",
    "security-reviewer",
    "devops-engineer",
  ],
};

const PHASE_TIMEOUT_MS: Record<Phase, number> = {
  discovery: 90_000,
  blueprint: 120_000,
  design: 180_000,
  build: 180_000,
  content: 90_000,
  quality: 120_000,
  ship: 150_000,
};

export const MAX_ATTEMPTS = 2;

export function taskInstructions(run: GraphRun, agent: GraphAgent): string {
  return [
    `Build "${run.title}" (${run.projectKind}). Your part: ${agent.description}`,
    `Deliver the artifacts your role owns, inside this scope: ${agent.fileScope.join(", ")}.`,
  ].join("\n");
}

export function buildTaskSpecs(run: GraphRun, agents: GraphAgent[]): TaskSpec[] {
  const selected = new Set(agents.map((agent) => agent.key));
  return agents.map((agent) => {
    const dependsOn = (DEPENDS_ON[agent.key] ?? []).filter(
      (key) => selected.has(key) && key !== agent.key,
    );
    return {
      taskKey: agent.key,
      agentKey: agent.key,
      title: `${agent.role}: ${run.title}`,
      instructions: taskInstructions(run, agent),
      priority: agent.priority,
      phase: agent.phase,
      dependsOn,
      timeoutMs: PHASE_TIMEOUT_MS[agent.phase] ?? 120_000,
      maxAttempts: MAX_ATTEMPTS,
    };
  });
}

export type GraphProblem = { task: string; problem: string };

/** Missing dependencies and cycles are fatal for a run, so this throws. */
export function assertAcyclic(tasks: TaskSpec[]): void {
  const byKey = new Map(tasks.map((task) => [task.taskKey, task]));
  const problems: GraphProblem[] = [];

  for (const task of tasks) {
    for (const dep of task.dependsOn) {
      if (!byKey.has(dep)) problems.push({ task: task.taskKey, problem: `missing dependency ${dep}` });
    }
  }
  if (problems.length > 0) {
    throw new Error(`Task graph is invalid: ${problems.map((p) => `${p.task}: ${p.problem}`).join("; ")}`);
  }

  const state = new Map<string, "visiting" | "done">();
  const visit = (key: string, trail: string[]): void => {
    if (state.get(key) === "done") return;
    if (state.get(key) === "visiting") {
      throw new Error(`Task graph has a cycle: ${[...trail, key].join(" -> ")}`);
    }
    state.set(key, "visiting");
    for (const dep of byKey.get(key)?.dependsOn ?? []) visit(dep, [...trail, key]);
    state.set(key, "done");
  };
  for (const task of tasks) visit(task.taskKey, []);
}

export type QueueTaskState = {
  taskKey: string;
  status: "pending" | "running" | "done" | "failed" | "blocked" | "cancelled";
  dependsOn: string[];
  priority: number;
  attempts: number;
  maxAttempts: number;
};

export type QueueView = {
  ready: string[];
  waiting: string[];
  blocked: string[];
  running: string[];
  done: string[];
  failed: string[];
};

/**
 * Pure view of the queue: what can start now, what waits on a dependency, what
 * can never start because a dependency failed, and what has finished.
 */
export function queueView(tasks: QueueTaskState[]): QueueView {
  const byKey = new Map(tasks.map((task) => [task.taskKey, task]));
  const done = tasks.filter((task) => task.status === "done").map((task) => task.taskKey);
  const doneSet = new Set(done);
  const failedSet = new Set(
    tasks.filter((task) => task.status === "failed" || task.status === "blocked").map((t) => t.taskKey),
  );

  const view: QueueView = { ready: [], waiting: [], blocked: [], running: [], done, failed: [] };

  for (const task of tasks) {
    if (task.status === "done") continue;
    if (task.status === "running") {
      view.running.push(task.taskKey);
      continue;
    }
    if (task.status === "failed" || task.status === "blocked" || task.status === "cancelled") {
      view.failed.push(task.taskKey);
      continue;
    }
    const deps = task.dependsOn.filter((dep) => byKey.has(dep));
    if (deps.some((dep) => failedSet.has(dep))) {
      view.blocked.push(task.taskKey);
    } else if (deps.every((dep) => doneSet.has(dep))) {
      view.ready.push(task.taskKey);
    } else {
      view.waiting.push(task.taskKey);
    }
  }

  const priority = (key: string) => byKey.get(key)?.priority ?? 0;
  view.ready.sort((a, b) => priority(b) - priority(a));
  return view;
}
