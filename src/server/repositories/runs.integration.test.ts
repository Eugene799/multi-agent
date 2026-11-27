import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { planRun } from "@/core/orchestrator/planner";
import { closeDb, getDb } from "@/db/client";
import { runs } from "@/db/schema";
import { createRun, getRun, listRuns } from "@/server/repositories/runs";

const marker = `integration-${Date.now()}`;
const createdIds: string[] = [];

afterAll(async () => {
  const db = getDb();
  for (const id of createdIds) {
    await db.delete(runs).where(eq(runs.id, id));
  }
  await closeDb();
});

describe("run repository (real Postgres)", () => {
  it("persists a run and its agent ladder, then reads it back", async () => {
    const prompt = `${marker} — a booking tool for a three-chair barbershop with reminders`;
    const plan = planRun({ prompt, projectKind: "app" }, { maxAgents: 16 });

    const created = await createRun({
      prompt,
      projectKind: "app",
      maxAgents: 16,
      plan,
    });
    createdIds.push(created.id);

    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.agents).toHaveLength(plan.agents.length);
    expect(created.agents.map((agent) => agent.agentKey)).toEqual(
      plan.agents.map((agent) => agent.key),
    );
    expect(created.agents[0]?.position).toBe(1);
    expect(created.agents.every((agent) => agent.status === "queued")).toBe(true);
    expect(created.agents.every((agent) => agent.name.length > 0)).toBe(true);

    const readBack = await getRun(created.id);
    expect(readBack?.title).toBe(created.title);
    expect(readBack?.prompt).toBe(prompt);
    expect(readBack?.agents).toHaveLength(plan.agents.length);
  });

  it("returns null for a run that does not exist", async () => {
    expect(await getRun("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("lists newest runs first", async () => {
    const first = await createRun({
      prompt: `${marker} first run`,
      projectKind: "blog",
      maxAgents: 16,
      plan: planRun({ prompt: `${marker} first run`, projectKind: "blog" }),
    });
    createdIds.push(first.id);

    await new Promise((resolve) => setTimeout(resolve, 10));

    const second = await createRun({
      prompt: `${marker} second run`,
      projectKind: "funnel",
      maxAgents: 16,
      plan: planRun({ prompt: `${marker} second run`, projectKind: "funnel" }),
    });
    createdIds.push(second.id);

    const listed = await listRuns(2);
    expect(listed[0]?.id).toBe(second.id);
    expect(listed[1]?.id).toBe(first.id);
  });

  it("rejects an agent key that is not in the roster", async () => {
    const plan = planRun({ prompt: marker, projectKind: "app" });
    const broken = {
      ...plan,
      agents: [...plan.agents.slice(0, 2), { key: "ghost-agent", reason: "nope", priority: 1 }],
    };

    await expect(
      createRun({ prompt: `${marker} broken`, projectKind: "app", maxAgents: 16, plan: broken }),
    ).rejects.toThrow();

    const leaked = await getDb().select().from(runs).where(eq(runs.prompt, `${marker} broken`));
    expect(leaked).toHaveLength(0);
  });
});
