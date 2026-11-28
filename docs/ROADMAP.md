# Roadmap

Phase 1 (plan) and Phase 2 (Ollama Cloud provider) are built. Later phases are scoped, not started.

## Phase 1 — Prompt-to-plan vertical slice (shipped)

- [x] TypeScript/Next.js project with a central config system (`src/config`).
- [x] Postgres schema, Drizzle migrations, seeded 21-agent roster.
- [x] Deterministic planner: ≤16 agents, phase-ordered, reason per assignment.
- [x] API: create/list/read runs + health, Zod validation, real error responses.
- [x] UI: launch, runs index, run detail, roster; loading/empty/error states.
- [x] Tests: planner unit suite, repository + API suite against real Postgres.
- [x] README, `.env.example`, environment and roadmap docs.

Acceptance: submit a brief, land on `/runs/<id>`, reload, and the plan returns from Postgres.

## Phase 2 — Ollama Cloud model provider (shipped)

- [x] Adapter on the OpenAI-compatible endpoint (`https://ollama.com/v1`), key read from
      `OLLAMA_API_KEY` at call time, configurable base URL and timeout.
- [x] Missing key → clear 503/`ProviderNotConfiguredError`; no fabricated output.
- [x] Model ids read from the live catalog (`https://ollama.com/api/tags`), never hardcoded, with
      per-tier and per-agent selection stored in settings.
- [x] Server-side connection test showing the model's actual reply, HTTP status, latency, request
      id and token usage, plus the provider's error text on failure.
- [x] `provider_calls` audit table; every attempted call stores status, latency and usage.
- [x] Runs snapshot the resolved provider/model per agent.

Acceptance: with the key set, the probe on `/settings/models` shows a real reply from Ollama Cloud.
Live verification is blocked while `OLLAMA_API_KEY` is absent; the UI says so instead of guessing.

## Phase 3 — Execution engine (shipped)

- [ ] OpenAI-compatible adapter reading keys from env.
- [x] Sixteen agent contracts: role, system prompt, input/output schema, acceptance criteria, file
      scope, and an independently configurable Ollama model per agent.
- [x] Durable job runner: dependency-ordered task rows, 1–16 concurrency, retries with backoff,
      per-task timeouts, cancellation, lease recovery on resume.
- [x] SSE run log endpoint, per-agent status transitions, token and latency accounting. The workspace
      reloads for new events; a subscribing client is still open.
- [x] Per-run file store with ownership claims and a controlled patch flow.
- [ ] Artifact tree with diff view and zip download (Phase 4); cost accounting (no price list assumed).

Acceptance: with a key set, a run advances through phases and writes files; without a key it fails
loudly with no fabricated output.

## Phase 4 — Generated projects and preview

- [ ] Artifact tree with highlighting and zip download.
- [ ] Sandboxed preview and iteration prompts that patch existing files.
- [ ] Templates (SaaS, blog, funnel) driven by pipeline presets.

Acceptance: a finished run opens a live preview of the generated app.

## Phase 5 — Accounts, teams, metering

- [ ] Auth (Clerk or Supabase Auth), workspaces, roles.
- [ ] Ownership checks on every route and page; per-workspace usage metering.
- [ ] Audit log and admin tuning screens.

Acceptance: two accounts see only their own runs.

## Phase 6 — Ship and grow (billing deferred)

- [x] Deployer: from a complete run with a green report, `POST /api/runs/:id/deploy` writes the
      release bundle, builds and starts a Docker container (name `hexade-<project>`, port printed in
      the deploy log), or commits the files to a GitHub branch through the Git Data API. Every
      attempt is a `deployments` row with target, status, commit/image and log.
- [ ] Custom domains for a live deploy.
- [ ] Evaluations: plan quality and build success on a golden prompt set.
- [ ] Payments and plans — deliberately not built yet.

Acceptance: push and deploy a finished run from the app.
