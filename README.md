# Hexade

**One prompt. Sixteen specialists.** Hexade is a multi-agent AI coding platform: describe the
product you want — a full-stack app, a website, a blog, a sales funnel or an internal business
system — and Hexade convenes a crew of up to 16 specialist agents and hands back a phase-by-phase
build plan you can read, explain and ship against.

This repository is an independent project. It does not contain, import or deploy NEXUS FORGE code,
data, credentials or infrastructure.

## What works today (Phases 1–3)

- Prompt intake with project kind and crew size (8 / 12 / 16).
- Deterministic planner (`planner-v1`) that selects ≤16 agents from the 16-role roster, records why
  each was assigned, and orders them discovery → blueprint → design → content → build → quality → ship.
- Execution engine: the plan becomes durable `run_tasks` rows with dependencies, priority, attempts,
  timeouts and leases; 1–16 agent slots run independent tasks concurrently, dependent tasks wait,
  failures retry and then block their dependents, and a dead worker's tasks are recovered on resume.
- Every task calls its own Ollama model, validates the reply against the agent's output schema, and
  writes files under ownership rules: an agent owns the paths it claims, and a write into another
  agent's file becomes a patch to apply or reject instead of a silent overwrite.
- SSE run log (`/api/runs/:id/events/stream`), shared run context, provider token/latency accounting.
- Postgres storage for runs, tasks, context, claims, patches, artifacts and the seeded roster.
- REST API with validation and real error responses; runs index and run detail screens.
- No payment processing; no key is required to plan, and no key is hardcoded.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript (strict) |
| Database | PostgreSQL 18 via Drizzle ORM + generated SQL migrations |
| Validation | Zod at every boundary (env, request bodies) |
| Styling | Tailwind CSS v4 with one token system in `src/app/globals.css` |
| Tests | Vitest (unit + API against real Postgres), Playwright (browser flows) |

## Local setup

Requirements: Node 24+, PostgreSQL 14+ running locally.

```bash
# 1. Install
npm install

# 2. Configure: copy the example, then set DATABASE_URL for your machine
cp .env.example .env.local

# 3. Create the databases (once)
createdb hexade && createdb hexade_test

# 4. Apply migrations and seed the 16-agent roster
npm run db:setup

# 5. Run it
npm run dev            # http://localhost:3000
```

Open `http://localhost:3000`, paste a brief, pick a kind, and press **Plan this build**. The run is
written to Postgres; `/runs` and reloading the run page both read it back.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server on port 3000 |
| `npm run build` | Production build |
| `npm start` | Serve the production build on port 3000 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: planner unit suite + API/repository suite against `hexade_test` |
| `npm run test:e2e` | Playwright flows (needs `npx playwright install chromium` once) |
| `npm run db:generate` | Generate a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Sync the agent roster from config into Postgres |
| `npm run db:setup` | `db:migrate` then `db:seed` |
| `npm run db:reset` | Development only: drop Hexade tables and re-apply migrations |

Environment variables are documented in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md); `.env.example`
lists every name. Real values never go in the repository.

## Ollama Cloud

Phase 2 wires one real provider: Ollama Cloud over its OpenAI-compatible endpoint. Planning still
needs no key; a model call does.

```bash
# 1. Create a key at https://ollama.com/settings/keys
# 2. Put it in .env.local (server-side only) and restart
printf '\nOLLAMA_API_KEY=your-key\n' >> .env.local
# 3. Open Model settings and press "Send test request"
open http://localhost:3000/settings/models
```

The probe shows the model's actual reply, the HTTP status, measured latency, the request id and the
token usage the provider reported; failed calls show the provider's own error text. Every attempt is
stored in `provider_calls`. Model ids are read live from `https://ollama.com/api/tags` — nothing is
hardcoded — and can be set per tier and per agent. Without `OLLAMA_API_KEY` the probe answers 503
with the missing variable name and never fabricates a response.

## Production hosting (no Vercel)

The app is a plain Node server plus Postgres, so it runs on any container host. A `Dockerfile`
(standalone Next.js output, non-root user) and `docker-compose.yml` (app, Postgres, and a one-shot
migration container) are in the repository root:

```bash
cp .env.example .env   # fill DATABASE_URL, OLLAMA_API_KEY
docker compose up -d --build
curl -fsS localhost:3000/api/health
```

Full instructions for a VPS, TLS with Caddy, Fly.io, Railway, Render, Coolify and backups are in
`docs/DEPLOY.md`. Settings → Deployment lists Docker (self-hosted) and GitHub as targets; no Vercel
token is read or stored anywhere.

## Project layout

```
src/
  app/                     routes: /, /build/*, /runs, /agents, /files, /tests, /settings/*, /api/*
  components/              header, composer, probe panel, model form, run views
  config/                  CENTRAL CONFIG: env.ts, app.ts, agents.ts, providers.ts, settings.ts
  core/
    orchestrator/planner.ts   pure, deterministic agent selection + tests
    engine/                   task graph, scheduler, ownership rules, agent contracts
    providers/                ollama.ts adapter + types (no fake output)
    types.ts                  shared domain types
  db/                      Drizzle schema, client, migrations output (db/migrations)
  server/                  HTTP helpers, repositories, engine (executor, run loop), catalog summary
scripts/                   migrate, seed, reset, env loader
tests/                     API tests (Vitest), browser flows (Playwright)
docs/                      architecture, environment, roadmap
```

## API

```bash
curl -s -X POST localhost:3000/api/runs \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"A subscription tracker for freelancers with invoices and revenue charts","projectKind":"app","maxAgents":12}'
```

- `POST /api/runs` → `201 { run }` (`400` validation, `415` non-JSON, `503` unseeded roster)
- `GET /api/runs?limit=20` → `{ items, count }`
- `GET /api/runs/:id` → `{ run, run.agents[] }` (`404` unknown, `400` bad UUID)
- `GET /api/health` → database reachability and seeded roster count
- `GET /api/providers/ollama/models` → current model catalog (public, keyless)
- `POST /api/providers/ollama/test` `{model?, prompt?, maxTokens?}` → real call result, or
  `503` `missing_key` when the server has no `OLLAMA_API_KEY`
- `PUT /api/settings/models` → tiers, per-agent overrides, crew cap
- `POST /api/runs/:id/execute` `{concurrency?, resume?}` → starts or resumes the engine (`202`)
- `GET /api/runs/:id/tasks` → durable tasks, shared context, file claims, proposed patches
- `POST /api/runs/:id/tasks/:taskKey/retry` → requeues one task and resumes the run
- `POST /api/runs/:id/patches/:patchId` `{decision:"applied"|"rejected"}` → controlled overwrite
- `GET /api/runs/:id/events/stream` → SSE snapshots of run status, tasks and log lines

## Notes

- Planning needs no AI keys. Execution reads `OLLAMA_API_KEY` on the server and fails loudly when it
  is missing; no placeholders exist. The OpenAI-compatible adapter is still a stub.
- A reasoning model can spend its whole token budget before writing content; the executor makes one
  retry with a larger budget, then reports the failure instead of storing a partial answer.
- The planner is deterministic by design: the same brief and kind always produce the same plan, and
  the planner version is stored on every run.

Licence: not decided yet.
