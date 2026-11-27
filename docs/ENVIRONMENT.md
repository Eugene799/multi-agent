# Environment variables

Copy `.env.example` to `.env.local` and fill in the required values. `.env.local` is git-ignored;
never commit real keys. For deploys, set the same names in the container or host environment (compose
reads `.env`; see `docs/DEPLOY.md`), not in the repo.

## Required

| Name | Example | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://ubuntu:ubuntu@localhost:5432/hexade` | Postgres connection used by the app, migrations and scripts. Must start with `postgres://` or `postgresql://`. |

## Optional

| Name | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test` or `production`. |
| `APP_URL` | `http://localhost:3000` | Base URL used in logs and future deploy links. |
| `NEXT_PUBLIC_PRODUCT_NAME` | `Hexade` | Public product name shown in the UI. |
| `HEXADE_MAX_AGENTS` | `16` | Hard ceiling on agents per run (1–16). |
| `HEXADE_DEBUG` | off | `1`/`true` enables verbose server logging. |
| `TEST_DATABASE_URL` | `postgresql://…:5432/hexade_test` | Database used by `npm test`; global setup migrates and seeds it. |

## Ollama Cloud (Phase 2, wired)

Ollama Cloud answers on the OpenAI-compatible endpoint `https://ollama.com/v1/chat/completions`.
The key is read by the server adapter at call time and is never sent to the browser, bundled in
client code or written to the call log. The adapter fails with `ProviderNotConfiguredError` when the
key is missing and never invents a response.

| Name | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_API_KEY` | — | Ollama Cloud API key (server-side only). Create one at https://ollama.com/settings/keys. |
| `OLLAMA_BASE_URL` | `https://ollama.com/v1` | OpenAI-compatible base URL; point at a self-hosted Ollama (`http://localhost:11434/v1`) if needed. |
| `OLLAMA_MODEL` | — | Model id that prefills the connection-test probe. Ids are listed live from https://ollama.com/api/tags and stored per tier/agent in Model settings, never hardcoded. |
| `OLLAMA_TIMEOUT_MS` | `60000` | Per-request timeout (1000–300000 ms); a timeout is reported, not retried silently. |

`GET /api/providers/ollama/models` returns the current catalog (public, no key required).
`POST /api/providers/ollama/test` runs the server-side connection test and records the attempted
call in `provider_calls` with its status, latency and reported token usage.

## Other providers (Phase 3 adapters)

Planned, not wired. Keys are read server-side only when those adapters land.

| Name | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | OpenAI-adapter key (server-side only). |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible gateway endpoint. |
| `HEXADE_MODEL_FAST` / `HEXADE_MODEL_BUILD` / `HEXADE_MODEL_REVIEW` | Ollama Cloud model per tier; per-agent defaults live in `src/config/settings.ts` (`DEFAULT_AGENT_MODELS`). |

## Integrations (Phase 6)

`EXA_API_KEY` (research), `GITHUB_TOKEN` (push generated projects). Deployment targets are
self-hosted Docker or GitHub; there is no Vercel integration — see `docs/DEPLOY.md`.

## Validation

All server environment values are parsed once in `src/config/env.ts` with Zod. A bad or missing value
throws one error listing every problem:

```
Invalid environment configuration:
  - DATABASE_URL: DATABASE_URL is required

Copy .env.example to .env.local and fill in the required values.
```

`GET /api/health` reports database reachability and whether the roster is seeded.
