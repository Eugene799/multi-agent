# Hexade — build plan

## Goal and users

Hexade is a multi-agent AI coding platform. A founder, operator or freelance developer pastes one
description of what they want (a web app, marketing site, blog, sales funnel or internal business
system) and Hexade assembles a plan of up to **16 specialist agents** — strategy, design, copy,
data, backend, frontend, growth, QA, security, accessibility, ops, docs — and then (from Phase 3)
runs them as a coordinated build.

"Working" for Phase 1 means: a visitor submits a prompt, Hexade's orchestrator derives a concrete
16-agent-or-fewer plan for that request, the run and its agent assignments are stored in Postgres,
and the browser lists and re-opens that run from the database on reload.

Design brief — for startup builders who want a full product built from one paragraph. Each screen
has one job: the home screen launches a run, the runs index shows what exists, the run screen
proves what was planned and why. Mood: precise, technical, calm. Direction: mission-control
editorial — inked dark canvas, amber signal accent, mono metadata against a single display face.
The memorable thing: the 16-agent roster laid out as a numbered build ladder you can read top to
bottom.

## Scope

In scope for Phase 1
- New standalone TypeScript project (this repo), Next.js App Router, strict TS.
- Central configuration system: typed env schema + app config + agent catalog + pipeline presets.
- Postgres schema with Drizzle migrations; agent catalog seeded by a seed script.
- Orchestrator planning module (deterministic agent selection for a project kind, capped at 16).
- REST API: create run, list runs, read run with its agent ladder, health.
- UI: submit screen, runs index, run detail; loading/empty/error states; responsive design tokens.
- Tests: planner unit tests, repository integration test against real Postgres, browser check.
- README, `.env.example`, roadmap with phase checklist.

Out of scope (explicitly)
- Payment processing, billing, invoicing.
- Real LLM provider calls beyond Ollama (Phase 3) — no OpenAI key exists yet, and none
  are hardcoded; Ollama Cloud is wired in Phase 2 and reports a missing key loudly.
- Auth/teams (Phase 5), generated-app preview hosting (Phase 4), deploy integrations (Phase 6).

## Architecture

- **Next.js 16 (App Router) + React 19 + TypeScript strict** — one deployable, server components
  read the DB directly, mutations go through route handlers. Reason: single language, fast start.
- **Postgres 18 + Drizzle ORM** with generated SQL migrations (`db/migrations`). Reason: real
  relational store for runs/agents/build steps; Drizzle keeps SQL visible and typed.
- **Zod** at every boundary: env config (`src/config/env.ts`) and request bodies. Reason: one
  validation vocabulary, typed config object exported to the app.
- **Central config** (`src/config/`): `env.ts`, `app.ts`, `agents.ts`, `pipelines.ts`. Reason: the
  roster, limits and project kinds live in one place, so API, planner and UI cannot drift.
- **Orchestrator core** (`src/core/orchestrator/planner.ts`): pure function
  `planRun(prompt, kind, options) -> selected agents`. Reason: testable without network or DB.
- **Provider layer** (`src/core/providers/`): adapter interface + registry reading keys from env.
  Phase 1 ships the interface and a `not-configured` stub only; no fake completions.
- **Server data layer** (`src/server/repositories/runs.ts`): the only place that writes runs.
  Route handlers are thin: validate → call repository → serialize.

Data model (Phase 1)
- `agents(key pk, name, role, discipline, phase, model_tier, description, capabilities jsonb,
  activates_for text[])` — seeded from `src/config/agents.ts`.
- `runs(id uuid pk, title, prompt, project_kind, status, agent_count, planner_version,
  created_at, updated_at)`.
- `run_agents(id uuid pk, run_id fk cascade, agent_key fk agents, position int, reason text,
  status)` — unique(run_id, agent_key).

Key routes
- `POST /api/runs` `{prompt, projectKind?}` → 201 `{run}`; validation errors → 400.
- `GET /api/runs?limit=` → list; `GET /api/runs/:id` → run + ordered agents; `GET /api/health`.
- Pages: `/` (launch a build), `/runs`, `/runs/[id]`, `/agents`.

Auth: none in Phase 1 (public local app); the user boundary is added in Phase 5 before teams.
Storage: Postgres via `DATABASE_URL`. Hosting: self-hosted container (Docker Compose or any PaaS running the image); local dev on port 3000. No Vercel.
Secrets: `DATABASE_URL` plus optional provider keys (`OLLAMA_API_KEY`, `OPENAI_API_KEY`)
and `EXA_API_KEY` are read from env/Vault and never committed.

## Risks and assumptions

- Ollama Cloud is the only wired provider; without `OLLAMA_API_KEY` the probe and any future
  execution step fail loudly. Assumed the hosted platform is reached at `https://ollama.com/v1`.
- Model ids are not hardcoded: they are read from the live catalog and saved per tier/agent, so a
  provider rename surfaces as a clear catalog/probe error instead of a silent wrong model.
- OpenAI keys may be absent → that adapter stays a stub in Phase 3 until added.
- Planner quality is heuristic (kind + keyword triggers) until Phase 3 adds model-assisted
  planning; the planner version is stored per run so plans stay explainable.
- Local Postgres is available at `postgresql://ubuntu:ubuntu@localhost:5432/hexade`.

## Phase 1: Prompt-to-plan vertical slice

Goal: submit a prompt, get a persisted, database-backed 16-agent plan, and reopen it.

- [x] Next.js + TypeScript project scaffold with strict config and design tokens.
- [x] Central config system (env schema, app config, 17-agent catalog, project kinds, limits).
- [x] Postgres schema + Drizzle migration + seed script for the agent catalog.
- [x] Planner engine that selects ≤16 agents deterministically and records a reason per agent.
- [x] API: POST/GET runs, run detail, health, with Zod validation and real error responses.
- [x] UI: launch, runs index, run detail, agents roster — real data only, all states handled.
- [x] Tests: planner unit suite, repository integration suite against Postgres, browser end-to-end.
- [x] README, `.env.example`, roadmap and phase checklist.

Acceptance: run `npm run dev`, paste a prompt on `/`, see the run appear on `/runs`, reload, and
find the same run and its agent ladder stored in Postgres.

## Phase 2: Ollama Cloud model provider

Goal: the platform can call a real hosted model, prove it did, and account for what came back.
- [x] Ollama adapter on the OpenAI-compatible endpoint `https://ollama.com/v1` — bearer key read
  from `OLLAMA_API_KEY` at call time, configurable base URL and timeout, usage and latency measured.
- [x] No key → `ProviderNotConfiguredError` and a 503 from the probe route; no fake output anywhere.
- [x] Current model ids read from `GET https://ollama.com/api/tags` (public, cached 5 min) and shown
  in the UI; saved ids are validated against that catalog, and a real request is the final proof.
- [x] Per-agent model overrides in settings; every run snapshots the resolved provider and model on
  `run_agents`, so later edits never rewrite a planned run.
- [x] Server-side connection test with the raw reply, HTTP status, latency, request id, token usage
  and the provider's own error text; every attempted call is recorded in `provider_calls`.
- [x] Tests: adapter success/usage/401/timeout, missing key, catalog parsing, schema, probe route
  with a persisted call row. UI verified at phone and desktop widths.

Acceptance: with `OLLAMA_API_KEY` set, "Send test request" on `/settings/models` shows the model's
actual reply with its status, latency and usage. Without the key, the probe reports the missing
secret and never invents an answer.

Not yet: streaming, cost pricing (no price list is assumed), and using the model inside the
execution pipeline — that belongs to Phase 3.

## Phase 3: Execution engine

Goal: agents actually build, with live progress.
- [ ] OpenAI-compatible adapter reading keys from env; no key → clear error.
- [x] Sixteen agent contracts: role, system prompt, input and output schema, acceptance criteria
      and file scope, each with its own Ollama model (`src/config/agents.ts`,
      `src/core/engine/contracts.ts`).
- [x] Task graph: the planner's crew becomes durable `run_tasks` rows with dependencies, priority,
      attempts, timeouts and a lease; the graph is cycle-checked before anything runs.
- [x] Durable scheduler: dependency-ordered claims (`FOR UPDATE SKIP LOCKED`), 1–16 agent slots,
      retries with backoff, per-task timeouts, cancellation, and recovery of a dead worker's tasks.
- [x] Executor: a real Ollama call per task, JSON validated against the agent's output schema,
      shared run context, and `provider_calls` usage accounting.
- [x] File ownership: per-run `file_claims`, controlled overwrite, and proposed patches when an
      agent writes outside its scope or into a file another agent owns.
- [x] SSE run log endpoint (`/api/runs/:id/events/stream`) and per-agent status transitions; the
      workspace reloads to pick up new events instead of subscribing. Token accounting.
- [ ] Artifact tree with syntax highlighting, diff view and zip download — file contents are stored
      per run; the tree belongs to Phase 4.
- [ ] Cost accounting: no price list is assumed, so only tokens and latency are recorded.

Acceptance: with a key configured, a run advances through phases, writes files, and the UI shows each
agent's real output and status as the run progresses (reload to refresh the log); without a key it
fails loudly, never with fake output. A live streaming client for the SSE endpoint is still open.

## Phase 4: Generated projects and preview

Goal: see what the agents built.
- [ ] Per-run artifact tree with syntax highlighting and download as zip.
- [ ] Isolated preview (sandboxed build) and iteration prompts that patch existing files.
- [ ] Run templates (SaaS, blog, funnel) seeded from pipeline presets.

Acceptance: a finished run opens a preview URL of the generated app.

## Phase 5: Accounts, teams, metering

Goal: multiple people safely using Hexade.
- [ ] Auth (Clerk or Supabase Auth), workspaces, membership roles.
- [ ] Run ownership checks on every route and page; per-workspace usage metering.
- [ ] Audit log and admin roster/tuning screens.

Acceptance: two accounts see only their own runs; usage is counted per workspace.

## Phase 6: Ship and grow (billing deferred)

Goal: hand the finished product to the world.
- [x] Deployer: `POST /api/runs/:id/deploy` packages a complete run's artifacts, then either builds
      and runs a self-hosted Docker container or commits them to a GitHub branch (Git Data API).
      Targets and repository live in Deployment settings; the deploy contract is enforced server-side.
- [ ] Custom domains and rollback to a previous deployment.
- [ ] Evaluations: plan quality and build success scored on a golden prompt set.
- [ ] Payments and plans — explicitly deferred until product-market signal; not built now.

Acceptance: a finished run can be pushed to GitHub and deployed from the app.
