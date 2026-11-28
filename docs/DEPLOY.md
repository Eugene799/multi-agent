# Deploying Hexade without Vercel

Hexade is a normal Node.js server (Next.js in standalone mode) plus Postgres, so it runs anywhere a container runs: your own VPS, a home server, Coolify, Dokploy, Fly.io, Railway, Render, or any Kubernetes cluster. Nothing in this repository targets Vercel.

## What you need

- A host with Docker and the Compose plugin.
- Two secrets: `OLLAMA_API_KEY` (required for agent runs) and optionally `GITHUB_TOKEN`.

## First deploy

```bash
git clone -b master https://github.com/Eugene799/multi-agent.git hexade
cd hexade

# Compose reads .env; never commit it.
cat > .env <<'ENV'
POSTGRES_USER=hexade
POSTGRES_PASSWORD=<choose-a-strong-password>
POSTGRES_DB=hexade
DATABASE_URL=postgres://hexade:<choose-a-strong-password>@db:5432/hexade
OLLAMA_API_KEY=<your-ollama-cloud-key>
OLLAMA_MODEL=glm-5.3-flash
ENV
chmod 600 .env

# Compose reads .env when it exists and falls back to exported shell
# variables otherwise; keep secrets out of docker-compose.yml.
docker compose up -d --build
```

That starts three things:

1. `db` — Postgres 18 with a named volume `db-data`.
2. `migrate` — a one-shot container that applies `db/migrations` and mirrors the 16-agent roster
   into Postgres, then exits. `app` does not start until it succeeds.
3. `app` — the production server on port 3000, running as a non-root user.

Check it:

```bash
curl -fsS localhost:3000/api/health
docker compose logs -f app
```

Open `http://<host>:3000`, go to Settings → Deployment and pick **Docker (self-hosted)**.

## Updating

```bash
git pull
docker compose up -d --build
```

The `migrate` container runs again first, so new migrations land before the new code serves traffic. The database volume survives rebuilds.

## Deploying a finished build from the app

Open a build that finished with a green test report and press **Deploy this build** in its Deploy
section (`POST /api/runs/:id/deploy`). The server enforces the deploy contract: only a `complete`
run with no failing tests ships, and every attempt becomes a row in `deployments`.

- **Docker target** — writes the release to `.deploys/<project>/<runId>/` (bundle, generated
  `Dockerfile`, static `server.mjs`, `compose.yml`, `release.json`). With a Docker daemon it builds
  `hexade/<project>:<run>` and starts (or replaces) the container `hexade-<project>`; the log shows
  the published URL. A build whose artifacts contain no HTML gets a generated release index page.
  Stop it with `docker rm -f hexade-<project>`.
- **GitHub target** — commits the artifacts to `productionBranch` in the configured repository
  through the Git Data API, one commit named after the run. It never force-pushes; if the branch
  moved, the attempt is retried against the new head once. Requires `GITHUB_TOKEN` with write access.

Without a Docker daemon the deploy is recorded as `bundle`, never as `live`.

## Putting it behind a domain and TLS

Put any reverse proxy in front of port 3000 — Caddy is the shortest path:

```
hexade.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Caddy obtains and renews the certificate. With nginx, proxy to `http://127.0.0.1:3000` and set `proxy_set_header Host $host;` so Next.js builds correct absolute URLs.

Only expose 3000 through the proxy: the app has no built-in authentication, so do not publish it to the open internet unfronted. Add basic auth or a VPN while it is private.

## Platform-as-a-service options

All of them accept the same `Dockerfile`:

- **Fly.io** — `fly launch --no-deploy`, then `fly secrets set OLLAMA_API_KEY=... DATABASE_URL=...`, `fly deploy`. Attach a managed Postgres with `fly postgres create` and run `npm run db:migrate` once against it.
- **Railway / Render** — create a service from the repository (Dockerfile is detected), add a Postgres plugin, set `DATABASE_URL` and `OLLAMA_API_KEY`, and run `npm run db:migrate` as a one-off command or pre-deploy step.
- **Coolify / Dokploy** — point them at the repo, choose Docker Compose, and paste the same `.env` values.

On these hosts the app runs as a single container; the `migrate` container exists because Compose makes it easy, and the same `npm run db:migrate` works from a build step or a one-off job.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. Inside Compose the host is `db`, e.g. `postgres://hexade:<password>@db:5432/hexade`. |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | yes (Compose) | Initialise the bundled database; keep the password in step with the one in `DATABASE_URL`. |
| `OLLAMA_API_KEY` | yes for runs | Ollama Cloud key, read server-side only. Without it, runs fail with `missing_key` instead of calling out. |
| `OLLAMA_MODEL` | no | Fallback model for agents that have no override. |
| `GITHUB_TOKEN` | no | Enables the repository connection on Settings → Deployment and is what the GitHub deploy target pushes with (needs write access to the configured `owner/name`). |
| `OLLAMA_BASE_URL` | no | Defaults to `https://ollama.com`; set it for a self-hosted Ollama. |
| `OLLAMA_TIMEOUT_MS` | no | Per-request timeout, default 60000, capped at 300000. |

## Backups

Everything durable is in Postgres: runs, tasks, artifacts, provider calls and settings. A logical backup is enough:

```bash
docker compose exec db pg_dump -U hexade hexade > hexade-$(date +%F).sql
```
