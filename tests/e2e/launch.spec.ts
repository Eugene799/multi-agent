import { expect, test } from "@playwright/test";

const PROMPT =
  "A booking site for a three-chair barbershop with class schedules, staff profiles and online deposits";

test("submits a prompt, plans a crew, and the run survives a reload", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("One prompt.");

  await page.getByLabel("Your brief").fill(PROMPT);
  await page.getByLabel("Website", { exact: false }).click();
  await page.getByRole("button", { name: /plan this build/i }).click();

  await page.waitForURL(/\/runs\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  const runUrl = page.url();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("booking site", {
    ignoreCase: true,
  });
  await expect(page.getByText(PROMPT)).toBeVisible();
  await expect(page.getByText("The crew, in build order")).toBeVisible();

  const assigned = page.getByText(/^\d+ assigned$/);
  await expect(assigned).toBeVisible();
  const assignedText = (await assigned.textContent()) ?? "";
  const count = Number(assignedText.split(" ")[0]);
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(16);

  // Reload: the run must come back from Postgres, not from client state.
  await page.reload();
  expect(page.url()).toBe(runUrl);
  await expect(page.getByText(PROMPT)).toBeVisible();
  await expect(page.getByText("Run record")).toBeVisible();
});

test("lists the new run on the runs page and rejects an empty brief", async ({ page }) => {
  await page.goto("/runs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Runs");
  await expect(page.getByRole("link", { name: /booking site/i }).first()).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("button", { name: /plan this build/i })).toBeDisabled();
});

test("the API answers with real run data", async ({ request }) => {
  const create = await request.post("/api/runs", {
    data: { prompt: `${PROMPT} — API check ${Date.now()}`, projectKind: "website" },
  });
  expect(create.status()).toBe(201);
  const { run } = (await create.json()) as { run: { id: string; agents: unknown[] } };
  expect(run.agents.length).toBeGreaterThan(0);

  const read = await request.get(`/api/runs/${run.id}`);
  expect(read.status()).toBe(200);

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  const body = (await health.json()) as { seededAgents: number };
  expect(body.seededAgents).toBeGreaterThan(0);
});
