import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { PATCH as patchRun } from "@/app/api/runs/[id]/route";
import { POST as cancelRunRoute } from "@/app/api/runs/[id]/cancel/route";
import { POST as retryRunRoute } from "@/app/api/runs/[id]/retry/route";
import { GET as getSettings, PUT as putSettings } from "@/app/api/settings/[scope]/route";
import { POST as createRunRoute } from "@/app/api/runs/route";
import { closeDb, getDb } from "@/db/client";
import { runs } from "@/db/schema";
import { defaultSettings } from "@/config/settings";
import { listRunEvents } from "@/server/repositories/runs";
import { readSettings } from "@/server/repositories/settings";

const marker = `controls-${Date.now()}`;
const createdIds: string[] = [];
const base = "http://localhost:3000";

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function create(prompt: string, projectKind = "app") {
  const response = await createRunRoute(
    jsonRequest(`${base}/api/runs`, "POST", { prompt, projectKind }),
  );
  const payload = (await response.json()) as { run?: { id: string; agentCount: number } };
  if (!payload.run?.id) throw new Error("run creation failed");
  createdIds.push(payload.run.id);
  return payload.run;
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

afterAll(async () => {
  const db = getDb();
  for (const id of createdIds) {
    await db.delete(runs).where(eq(runs.id, id));
  }
  await closeDb();
});

describe("PATCH /api/runs/:id", () => {
  it("re-plans an existing run and logs the revision", async () => {
    const run = await create(`${marker} — a booking site for a three-chair barbershop`);

    const response = await patchRun(
      jsonRequest(`${base}/api/runs/${run.id}`, "PATCH", {
        prompt: `${marker} — a booking site plus a loyalty programme for regulars`,
        projectKind: "website",
        maxAgents: 6,
      }),
      params(run.id),
    );
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      run: { prompt: string; projectKind: string; status: string; agentCount: number };
    };
    expect(body.run.projectKind).toBe("website");
    expect(body.run.status).toBe("planned");
    expect(body.run.agentCount).toBeLessThanOrEqual(6);

    const events = await listRunEvents(run.id);
    expect(events.some((event) => /Plan revised/i.test(event.message))).toBe(true);
  });

  it("rejects a brief under the minimum length", async () => {
    const run = await create(`${marker} — an events microsite`);
    const response = await patchRun(
      jsonRequest(`${base}/api/runs/${run.id}`, "PATCH", { prompt: "short" }),
      params(run.id),
    );
    expect(response.status).toBe(400);
  });
});

describe("cancel and retry", () => {
  it("cancels a planned run, then re-queues it on retry", async () => {
    const run = await create(`${marker} — a portfolio for a ceramics studio`);

    const cancelled = await cancelRunRoute(
      new Request(`${base}/api/runs/${run.id}/cancel`, { method: "POST" }),
      params(run.id),
    );
    expect(cancelled.status).toBe(200);
    const cancelledBody = (await cancelled.json()) as { run: { status: string } };
    expect(cancelledBody.run.status).toBe("cancelled");

    const retried = await retryRunRoute(
      new Request(`${base}/api/runs/${run.id}/retry`, { method: "POST" }),
      params(run.id),
    );
    expect(retried.status).toBe(200);
    const retriedBody = (await retried.json()) as {
      run: { status: string; agents: Array<{ status: string }> };
    };
    expect(retriedBody.run.status).toBe("planned");
    expect(retriedBody.run.agents.every((agent) => agent.status === "queued")).toBe(true);
  });

  it("refuses to retry a run that was never cancelled", async () => {
    const run = await create(`${marker} — a scheduling tool for a physio clinic`);
    const response = await retryRunRoute(
      new Request(`${base}/api/runs/${run.id}/retry`, { method: "POST" }),
      params(run.id),
    );
    expect(response.status).toBe(409);
  });

  it("returns 404 for an unknown run", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    const response = await cancelRunRoute(
      new Request(`${base}/api/runs/${missing}/cancel`, { method: "POST" }),
      params(missing),
    );
    expect(response.status).toBe(404);
  });
});

describe("settings API", () => {
  let originalDeployment = defaultSettings("deployment");

  beforeAll(async () => {
    originalDeployment = (await readSettings("deployment")).value;
  });

  it("stores validated deployment settings and reads them back", async () => {
    const payload = {
      target: "vercel",
      projectName: "hexade-test",
      productionBranch: "main",
      autoDeploy: true,
    };
    const put = await putSettings(
      jsonRequest(`${base}/api/settings/deployment`, "PUT", payload),
      { params: Promise.resolve({ scope: "deployment" }) },
    );
    expect(put.status).toBe(200);

    const get = await getSettings(new Request(`${base}/api/settings/deployment`), {
      params: Promise.resolve({ scope: "deployment" }),
    });
    expect(get.status).toBe(200);
    const body = (await get.json()) as { value: typeof payload };
    expect(body.value.projectName).toBe("hexade-test");
    expect(body.value.autoDeploy).toBe(true);
  });

  it("rejects an invalid project name and an invalid timezone", async () => {
    const badProject = await putSettings(
      jsonRequest(`${base}/api/settings/deployment`, "PUT", {
        target: "vercel",
        projectName: "Not Valid!",
        productionBranch: "main",
        autoDeploy: false,
      }),
      { params: Promise.resolve({ scope: "deployment" }) },
    );
    expect(badProject.status).toBe(400);

    const badZone = await putSettings(
      jsonRequest(`${base}/api/settings/account`, "PUT", {
        displayName: "Operator",
        workspaceName: "Workspace",
        timezone: "Mars/Olympus",
      }),
      { params: Promise.resolve({ scope: "account" }) },
    );
    expect(badZone.status).toBe(400);
  });

  it("rejects an unknown scope", async () => {
    const response = await getSettings(new Request(`${base}/api/settings/secrets`), {
      params: Promise.resolve({ scope: "secrets" }),
    });
    expect(response.status).toBe(404);
  });

  afterAll(async () => {
    await putSettings(
      jsonRequest(`${base}/api/settings/deployment`, "PUT", originalDeployment),
      { params: Promise.resolve({ scope: "deployment" }) },
    );
  });
});
