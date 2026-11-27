import { queueView, type QueueTaskState } from "./graph";

/**
 * Dependency-aware queue drainer. It owns no storage and no provider: the caller
 * supplies a port (durable task state) and an executor. That makes concurrency,
 * retries and cancellation testable with a fake port and no network.
 */

export type ClaimedTask = { taskKey: string; attempt: number; maxAttempts: number };

export type SchedulerPort = {
  loadQueue: () => Promise<QueueTaskState[]>;
  claim: (taskKey: string, leaseMs: number) => Promise<ClaimedTask | null>;
  succeed: (taskKey: string, output: unknown) => Promise<void>;
  fail: (taskKey: string, error: string, willRetry: boolean) => Promise<void>;
  cancelled: () => Promise<boolean>;
};

export type SchedulerOptions = {
  port: SchedulerPort;
  concurrency: number;
  execute: (taskKey: string, signal: AbortSignal) => Promise<unknown>;
  signal?: AbortSignal;
  /** How long a claimed task may stay in flight before a resume reclaims it. */
  leaseMs?: number;
  /** Base backoff before a retry; multiplied by the attempt number. */
  backoffMs?: number;
  onEvent?: (message: string) => void | Promise<void>;
};

export type SchedulerResult = {
  started: number;
  completed: number;
  failedAttempts: number;
  stopped: "done" | "cancelled" | "stalled";
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function drainQueue(options: SchedulerOptions): Promise<SchedulerResult> {
  const {
    port,
    concurrency,
    execute,
    signal,
    leaseMs = 15 * 60_000,
    backoffMs = 600,
    onEvent,
  } = options;

  const slots = Math.min(Math.max(Math.floor(concurrency), 1), 16);
  const inFlight = new Map<string, Promise<void>>();
  const controllers = new Set<AbortController>();
  let started = 0;
  let completed = 0;
  let failedAttempts = 0;

  const isCancelled = async (): Promise<boolean> => {
    if (signal?.aborted) return true;
    return port.cancelled();
  };

  const stopInFlight = async (): Promise<void> => {
    for (const controller of controllers) controller.abort();
    await Promise.allSettled([...inFlight.values()]);
  };

  for (;;) {
    if (await isCancelled()) {
      await stopInFlight();
      return { started, completed, failedAttempts, stopped: "cancelled" };
    }

    const state = await port.loadQueue();
    const view = queueView(state);
    const capacity = slots - inFlight.size;
    const candidates = view.ready.filter((key) => !inFlight.has(key)).slice(0, Math.max(capacity, 0));

    let claimedThisRound = 0;
    for (const taskKey of candidates) {
      const claim = await port.claim(taskKey, leaseMs);
      if (!claim) continue;
      claimedThisRound += 1;
      started += 1;
      const controller = new AbortController();
      controllers.add(controller);

      const promise = (async () => {
        try {
          if (onEvent) await onEvent(`${claim.taskKey} started (attempt ${claim.attempt})`);
          const output = await execute(claim.taskKey, controller.signal);
          await port.succeed(claim.taskKey, output);
          completed += 1;
          if (onEvent) await onEvent(`${claim.taskKey} finished`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const willRetry = !controller.signal.aborted && claim.attempt < claim.maxAttempts;
          failedAttempts += 1;
          await port.fail(claim.taskKey, message, willRetry);
          if (onEvent) {
            await onEvent(
              `${claim.taskKey} failed${willRetry ? `, retrying: ${message}` : `: ${message}`}`,
            );
          }
          if (willRetry) await sleep(backoffMs * claim.attempt);
        } finally {
          controllers.delete(controller);
          inFlight.delete(claim.taskKey);
        }
      })();

      inFlight.set(claim.taskKey, promise);
    }

    if (inFlight.size > 0) {
      await Promise.race(inFlight.values());
      continue;
    }

    if (claimedThisRound === 0) {
      const pending = state.filter((task) => task.status === "pending").length;
      if (pending > 0 && view.ready.length > 0) {
        await sleep(150);
        continue;
      }
      return { started, completed, failedAttempts, stopped: pending > 0 ? "stalled" : "done" };
    }
  }
}
