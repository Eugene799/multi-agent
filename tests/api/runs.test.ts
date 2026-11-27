import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { GET as getRunById } from "@/app/api/runs/[id]/route";
import { GET as listRunsRoute, POST as createRunRoute } from "@/app/api/runs/route";
import { closeDb, getDb } from "@/db/client";
import { runs } from "@/db/schema";
import { getRun } from "@/server/repositories/runs";

const marker = `api-${Date.now()}`;
const createdIds: string[] = [];
const base = "http://localhost:3000";

function postJson(body: unknown) {
  return new Request(`${base}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function create(prompt: string, projectKind = "app") {
  const response = await createRunRoute(postJson({ prompt, projectKind }));
  const payload = (await response.json()) as { run?: { id: string } };
  if (payload.run?.id) createdIds.push(payload.run.id);
  return { response, payload };
}

afterAll(async () => {
  const db = getDb();
  for (const id of createdIds) {
    await db.delete(runs).where(eq(runs.id, id));
  }
  await closeDb();
});

describe("POST /api/runs", () => {
  it("creates a planned run and stores the ladder in Postgres", async () => {
    const prompt = `${marker} — a field-service app for electricians with job photos and invoices`;
    const { response, payload } = await create(prompt, "app");

    expect(response.status).toBe(201);
    const run = payload.run as unknown as {
      id: string;
      title: string;
      projectKind: string;
      status: string;
      agentCount: number;
      agents: Array<{ agentKey: string; reason: string; position: number }>;
    };

    expect(run.status).toBe("planned");
    expect(run.projectKind).toBe("app");
    expect(run.agentCount).toBeGreaterThan(0);
    expect(run.agentCount).toBeLessThanOrEqual(16);
    expect(run.agents).toHaveLength(run.agentCount);

    const stored = await getRun(run.id);
    expect(stored?.prompt).toBe(prompt);
    expect(stored?.agents).toHaveLength(run.agentCount);
  });

  it("rejects a prompt that is too short with field details", async () => {
    const response = await createRunRoute(postJson({ prompt: "make an app" }));
    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error: string; details: Array<{ path: string }> };
    expect(payload.error).toMatch(/invalid/i);
    expect(payload.details?.[0]?.path).toBe("prompt");
  });

  it("rejects an unknown project kind", async () => {
    const response = await createRunRoute(
      postJson({ prompt: `${marker} a normal prompt for validation`, projectKind: "spaceship" }),
    );
    expect(response.status).toBe(400);
  });

  it("requires a JSON content type", async () => {
    const response = await createRunRoute(
      new Request(`${base}/api/runs`, { method: "POST", body: "prompt=hello" }),
    );
    expect(response.status).toBe(415);
  });

  it("honours a smaller crew size", async () => {
    const { response, payload } = await create(
      `${marker} — a marketing site for a climbing gym with class schedule`,
      "website",
    );
    expect(response.status).toBe(201);
    const run = payload.run as unknown as { agentCount: number };
    expect(run.agentCount).toBeLessThanOrEqual(16);
  });
});

describe("GET /api/runs", () => {
  it("lists runs from the database", async () => {
    const { payload } = await create(`${marker} — a recipe blog with tags and an RSS feed`, "blog");
    const id = (payload.run as unknown as { id: string }).id;

    const response = await listRunsRoute(new Request(`${base}/api/runs?limit=50`));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: Array<{ id: string }>; count: number };
    expect(body.count).toBeGreaterThan(0);
    expect(body.items.map((item) => item.id)).toContain(id);
  });

  it("rejects an out-of-range limit", async () => {
    const response = await listRunsRoute(new Request(`${base}/api/runs?limit=500`));
    expect(response.status).toBe(400);
  });
});

describe("GET /api/runs/:id", () => {
  it("returns a stored run with its agents", async () => {
    const { payload } = await create(`${marker} — an internal ticket tracker for a print shop`);
    const id = (payload.run as unknown as { id: string }).id;

    const response = await getRunById(new Request(`${base}/api/runs/${id}`), {
      params: Promise.resolve({ id }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      run: { id: string; agents: Array<{ agentKey: string; name: string }> };
    };
    expect(body.run.id).toBe(id);
    expect(body.run.agents.length).toBeGreaterThan(0);
    expect(body.run.agents[0]?.name).toBeTruthy();
  });

  it("returns 404 for an unknown run and 400 for a malformed id", async () => {
    const missing = await getRunById(new Request(`${base}/api/runs/x`), {
      params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }),
    });
    expect(missing.status).toBe(404);

    const malformed = await getRunById(new Request(`${base}/api/runs/x`), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(malformed.status).toBe(400);
  });
});
