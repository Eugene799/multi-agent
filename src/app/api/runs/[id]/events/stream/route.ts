import { isRunActive } from "@/server/engine/run";
import { getRunSummaryRow, listTaskRecords } from "@/server/repositories/tasks";
import { listRunEvents } from "@/server/repositories/runs";
import { isUuid, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const TERMINAL = new Set(["complete", "failed", "cancelled"]);

/**
 * Run log over Server-Sent Events. Each tick sends the whole durable snapshot —
 * run status, task rows and the latest log lines — so a reconnect never loses
 * state: the client just renders the newest snapshot it received.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError(400, "Run id must be a UUID");

  const encoder = new TextEncoder();
  const deadline = Date.now() + 10 * 60_000;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let finished = false;
      const close = () => {
        if (finished) return;
        finished = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const send = (event: string, data: unknown) => {
        if (finished) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      while (!finished) {
        if (request.signal.aborted) return close();
        try {
          const run = await getRunSummaryRow(id);
          if (!run) {
            send("error", { message: "Run not found" });
            return close();
          }
          const [tasks, events] = await Promise.all([
            listTaskRecords(id),
            listRunEvents(id, 200),
          ]);
          send("snapshot", {
            status: run.status,
            active: isRunActive(id),
            tasks: tasks.map((task) => ({
              taskKey: task.taskKey,
              agentKey: task.agentKey,
              agentRole: task.agentRole,
              status: task.status,
              attempts: task.attempts,
              model: task.model,
              durationMs: task.durationMs,
              error: task.error,
            })),
            events: events.slice(-40).map((event) => ({
              level: event.level,
              message: event.message,
              at: event.createdAt,
            })),
          });
          if (TERMINAL.has(run.status) && !isRunActive(id)) return close();
        } catch (error) {
          send("error", { message: error instanceof Error ? error.message : "stream failed" });
          return close();
        }
        if (Date.now() > deadline) {
          send("timeout", { message: "Stream closed after 10 minutes; reconnect to continue." });
          return close();
        }
        await sleep(1500);
      }
    },
    cancel() {
      /* client went away */
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
