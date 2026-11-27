import { describe, expect, it } from "vitest";

import { queueView, type QueueTaskState } from "@/core/engine/graph";
import { drainQueue, type ClaimedTask, type SchedulerPort } from "@/core/engine/scheduler";

/**
 * In-memory port with the same contract as the Postgres store. It is enough to
 * prove concurrency, dependency ordering, retries and cancellation without a
 * database or a network call.
 */
function memoryPort(seed: Array<Partial<QueueTaskState> & { taskKey: string }>): SchedulerPort & {
  tasks: Map<string, QueueTaskState>;
} {
  const tasks = new Map<string, QueueTaskState>(
    seed.map((task) => [
      task.taskKey,
      {
        taskKey: task.taskKey,
        status: task.status ?? "pending",
        dependsOn: task.dependsOn ?? [],
        priority: task.priority ?? 1,
        attempts: task.attempts ?? 0,
        maxAttempts: task.maxAttempts ?? 2,
      },
    ]),
  );

  return {
    tasks,
    loadQueue: async () => [...tasks.values()].map((task) => ({ ...task, dependsOn: [...task.dependsOn] })),
    claim: async (taskKey: string): Promise<ClaimedTask | null> => {
      const task = tasks.get(taskKey);
      if (!task || task.status !== "pending") return null;
      task.status = "running";
      task.attempts += 1;
      return { taskKey, attempt: task.attempts, maxAttempts: task.maxAttempts };
    },
    succeed: async (taskKey: string) => {
      const task = tasks.get(taskKey);
      if (task) task.status = "done";
    },
    fail: async (taskKey: string, _error: string, willRetry: boolean) => {
      const task = tasks.get(taskKey);
      if (!task) return;
      task.status = willRetry ? "pending" : "failed";
      if (!willRetry) {
        for (const other of tasks.values()) {
          if (other.status === "pending" && other.dependsOn.includes(taskKey)) other.status = "blocked";
        }
      }
    },
    cancelled: async () => false,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("scheduler", () => {
  it("runs independent tasks concurrently but never above the slot limit", async () => {
    const port = memoryPort(["a", "b", "c", "d", "e"].map((taskKey) => ({ taskKey })));
    let active = 0;
    let peak = 0;
    const order: string[] = [];

    const result = await drainQueue({
      port,
      concurrency: 2,
      backoffMs: 1,
      execute: async (taskKey) => {
        active += 1;
        peak = Math.max(peak, active);
        order.push(taskKey);
        await sleep(15);
        active -= 1;
        return { summary: taskKey };
      },
    });

    expect(result.stopped).toBe("done");
    expect(result.completed).toBe(5);
    expect(peak).toBe(2);
    expect(order).toHaveLength(5);
  });

  it("does not start a dependent task before its prerequisite finishes", async () => {
    const port = memoryPort([
      { taskKey: "architect" },
      { taskKey: "frontend", dependsOn: ["architect"], priority: 9 },
    ]);
    const order: string[] = [];

    const result = await drainQueue({
      port,
      concurrency: 4,
      backoffMs: 1,
      execute: async (taskKey) => {
        order.push(taskKey);
        if (taskKey === "architect") await sleep(25);
        return { summary: taskKey };
      },
    });

    expect(result.completed).toBe(2);
    expect(order).toEqual(["architect", "frontend"]);
  });

  it("retries a failed attempt up to maxAttempts, then fails the task", async () => {
    const port = memoryPort([{ taskKey: "flaky", maxAttempts: 3 }]);
    let attempts = 0;

    const result = await drainQueue({
      port,
      concurrency: 1,
      backoffMs: 1,
      execute: async () => {
        attempts += 1;
        throw new Error("model returned no JSON");
      },
    });

    expect(attempts).toBe(3);
    expect(result.failedAttempts).toBe(3);
    expect(port.tasks.get("flaky")?.status).toBe("failed");
  });

  it("recovers after one failed attempt", async () => {
    const port = memoryPort([{ taskKey: "flaky", maxAttempts: 2 }]);
    let attempts = 0;

    const result = await drainQueue({
      port,
      concurrency: 1,
      backoffMs: 1,
      execute: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("timeout");
        return { summary: "ok" };
      },
    });

    expect(result.completed).toBe(1);
    expect(port.tasks.get("flaky")?.status).toBe("done");
  });

  it("blocks dependents when a prerequisite finally fails", async () => {
    const port = memoryPort([
      { taskKey: "backend", maxAttempts: 1 },
      { taskKey: "frontend", dependsOn: ["backend"] },
    ]);
    let ranFrontend = false;

    const result = await drainQueue({
      port,
      concurrency: 2,
      backoffMs: 1,
      execute: async (taskKey) => {
        if (taskKey === "frontend") ranFrontend = true;
        throw new Error("provider down");
      },
    });

    expect(ranFrontend).toBe(false);
    expect(result.stopped).toBe("done");
    expect(port.tasks.get("frontend")?.status).toBe("blocked");
    const view = queueView([...port.tasks.values()]);
    expect(view.failed).toContain("frontend");
  });

  it("stops claiming work when the run is cancelled", async () => {
    const port = memoryPort(["a", "b", "c", "d"].map((taskKey) => ({ taskKey })));
    let cancel = false;
    const wrapped: SchedulerPort = {
      ...port,
      cancelled: async () => cancel,
    };
    let started = 0;

    const result = await drainQueue({
      port: wrapped,
      concurrency: 1,
      backoffMs: 1,
      execute: async () => {
        started += 1;
        cancel = true;
        return { summary: "first" };
      },
    });

    expect(result.stopped).toBe("cancelled");
    expect(started).toBe(1);
  });

  it("honours an abort signal before claiming anything", async () => {
    const port = memoryPort(["a", "b"].map((taskKey) => ({ taskKey })));
    const controller = new AbortController();
    controller.abort();

    const result = await drainQueue({
      port,
      concurrency: 2,
      signal: controller.signal,
      execute: async () => ({ summary: "never" }),
    });

    expect(result).toEqual({ started: 0, completed: 0, failedAttempts: 0, stopped: "cancelled" });
  });
});
