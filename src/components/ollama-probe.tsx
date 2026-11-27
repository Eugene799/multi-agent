"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import type {
  OllamaProbeFailure,
  OllamaProbeSuccess,
} from "@/core/providers/ollama-types";
import type { ProviderCallRecord, ProviderCallStats } from "@/core/types";
import { useOllamaCatalog } from "@/lib/use-ollama-catalog";

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace("T", " ")}Z`;
}

function formatMs(ms: number | null): string {
  if (ms === null) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;
}

function formatTokens(usage: { inputTokens: number | null; outputTokens: number | null; totalTokens: number | null } | null | undefined): string {
  if (!usage) return "—";
  const parts: string[] = [];
  if (usage.inputTokens !== null) parts.push(`${usage.inputTokens} in`);
  if (usage.outputTokens !== null) parts.push(`${usage.outputTokens} out`);
  if (usage.totalTokens !== null) parts.push(`${usage.totalTokens} total`);
  return parts.length > 0 ? parts.join(" · ") : "not reported";
}

export function OllamaProbe({
  keyPresent,
  defaultModel,
  chatEndpoint,
  catalogUrl,
  timeoutMs,
  recent,
  stats,
}: {
  keyPresent: boolean;
  defaultModel: string;
  chatEndpoint: string;
  catalogUrl: string;
  timeoutMs: number;
  recent: ProviderCallRecord[];
  stats: ProviderCallStats;
}) {
  const router = useRouter();
  const catalog = useOllamaCatalog();
  const [model, setModel] = useState(defaultModel);
  const [prompt, setPrompt] = useState("");
  const [maxTokens, setMaxTokens] = useState(160);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<OllamaProbeSuccess | null>(null);
  const [failure, setFailure] = useState<OllamaProbeFailure | null>(null);
  const [transportStatus, setTransportStatus] = useState<number | null>(null);
  const [validation, setValidation] = useState<string | null>(null);

  const modelNames = useMemo(
    () => new Set(catalog.models.map((entry) => entry.name)),
    [catalog.models],
  );

  function validateId() {
    const id = model.trim();
    if (!id) {
      setValidation("Enter a model id first.");
      return;
    }
    if (catalog.status === "loading") {
      setValidation("The catalog is still loading.");
      return;
    }
    if (catalog.status === "error") {
      setValidation(`Catalog unavailable (${catalog.error ?? "unknown error"}). A live request can still prove the id.`);
      return;
    }
    const exact = modelNames.has(id);
    const prefixed = Array.from(modelNames).find((name) => name.startsWith(`${id}:`));
    if (exact || prefixed) {
      setValidation(`In the current catalog: ${exact ? id : prefixed}.`);
    } else {
      setValidation(`Not in the current catalog (${catalog.total} ids). A successful live request is still proof.`);
    }
  }

  async function probe(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    setFailure(null);
    setTransportStatus(null);
    setValidation(null);
    try {
      const response = await fetch("/api/providers/ollama/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          model: model.trim(),
          prompt: prompt.trim() || undefined,
          maxTokens,
        }),
      });
      setTransportStatus(response.status);
      const payload = await response.json().catch(() => null);

      if (payload && payload.ok === true) {
        setResult(payload as OllamaProbeSuccess);
        router.refresh();
        return;
      }

      const shape: OllamaProbeFailure =
        payload && typeof payload.error === "object" && payload.error !== null
          ? (payload as OllamaProbeFailure)
          : {
              ok: false,
              keyPresent,
              model: model.trim(),
              endpoint: chatEndpoint,
              httpStatus: null,
              latencyMs: null,
              error: {
                code: "transport",
                message:
                  typeof payload?.error === "string"
                    ? payload.error
                    : `The probe endpoint answered HTTP ${response.status} without a readable body.`,
              },
            };
      setFailure(shape);
      if (shape.callId) router.refresh();
    } catch {
      setFailure({
        ok: false,
        keyPresent,
        model: model.trim(),
        endpoint: chatEndpoint,
        httpStatus: null,
        latencyMs: null,
        error: {
          code: "transport",
          message: "The server did not answer. The probe never reached Ollama Cloud.",
        },
      });
    } finally {
      setPending(false);
    }
  }

  const statusTone = result ? "text-accent" : failure ? "text-danger" : "text-muted";

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="label-mono text-text">Ollama Cloud · live connection test</span>
          <span className={keyPresent ? "badge badge-accent" : "badge badge-warn"}>
            {keyPresent ? "key present" : "key missing"}
          </span>
        </div>
        <span className="num text-2xs text-faint">timeout {Math.round(timeoutMs / 1000)}s</span>
      </div>

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-faint">
          <span>
            POST <span className="font-mono text-muted">{chatEndpoint}</span>
          </span>
          <a
            className="link-underline font-mono"
            href={catalogUrl}
            target="_blank"
            rel="noreferrer"
          >
            catalog
          </a>
          <a
            className="link-underline font-mono"
            href="https://docs.ollama.com/api/openai-compatibility.md"
            target="_blank"
            rel="noreferrer"
          >
            api docs
          </a>
          <span aria-live="polite">
            {catalog.status === "ready"
              ? `${catalog.total} ids · fetched ${formatTime(catalog.fetchedAt)}`
              : catalog.status === "loading"
                ? "loading catalog…"
                : catalog.status === "error"
                  ? "catalog unavailable"
                  : ""}
          </span>
          <button
            type="button"
            onClick={() => void catalog.reload()}
            className="link-underline font-mono"
            disabled={catalog.status === "loading"}
          >
            refresh
          </button>
        </div>

        {!keyPresent ? (
          <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-3 text-xs text-warn">
            <p className="font-mono text-2xs uppercase tracking-wide">OLLAMA_API_KEY is not set</p>
            <p className="mt-1 text-muted">
              Add <span className="font-mono text-text">OLLAMA_API_KEY</span> in Settings › Vault
              (or <span className="font-mono text-text">.env.local</span>) and restart the server.
              The catalog below is public, but a model call needs the key. No request is sent and
              no response is invented while it is missing.
            </p>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <form onSubmit={probe} className="space-y-3" aria-busy={pending}>
            <div>
              <label htmlFor="probe-model" className="label-mono text-text">
                Model id
              </label>
              <input
                id="probe-model"
                className="input mt-1.5 font-mono text-sm"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="model id from the catalog"
                list="ollama-model-ids"
                autoComplete="off"
                spellCheck={false}
                maxLength={80}
              />
              <datalist id="ollama-model-ids">
                {catalog.models.map((entry) => (
                  <option key={entry.name} value={entry.name} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-2xs text-faint">
                  {catalog.status === "ready"
                    ? `${catalog.total} ids currently served. Ids are saved verbatim, not guessed.`
                    : "Ids are checked against the live catalog when it loads."}
                </p>
                <button
                  type="button"
                  onClick={validateId}
                  className="link-underline font-mono text-2xs uppercase tracking-wide"
                >
                  check id
                </button>
              </div>
              {validation ? (
                <p role="status" className="mt-1 text-2xs text-info">
                  {validation}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="probe-prompt" className="label-mono text-text">
                Prompt
              </label>
              <textarea
                id="probe-prompt"
                className="textarea mt-1.5 min-h-[72px] text-sm"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Optional. Defaults to: confirm you received this probe."
                maxLength={2000}
                rows={2}
              />
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-32">
                <label htmlFor="probe-tokens" className="label-mono text-text">
                  Max tokens
                </label>
                <input
                  id="probe-tokens"
                  type="number"
                  min={8}
                  max={1024}
                  step={8}
                  className="input mt-1.5 font-mono text-sm"
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value))}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={pending || !keyPresent || model.trim().length === 0}
              >
                {pending ? "Waiting on Ollama…" : "Send test request"}
              </button>
            </div>
            <p className="text-2xs text-faint">
              Runs on the server. The key never enters this page, the response, or the logs.
            </p>
          </form>

          <div className="panel-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
              <span className="label-mono text-muted">Response</span>
              <span className={`num text-2xs ${statusTone}`} role="status" aria-live="polite">
                {pending
                  ? "in flight"
                  : result
                    ? "ok"
                    : failure
                      ? "failed"
                      : "no request yet"}
              </span>
            </div>

            <div className="p-3">
              {pending ? (
                <div className="space-y-2" aria-hidden>
                  <div className="skeleton h-3 w-1/3" />
                  <div className="skeleton h-3 w-5/6" />
                  <div className="skeleton h-3 w-2/3" />
                </div>
              ) : result ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge badge-accent">HTTP {result.httpStatus}</span>
                    <span className="badge">{result.model}</span>
                    <span className="num text-2xs text-muted">{formatMs(result.latencyMs)}</span>
                    <span className="num text-2xs text-faint">{formatTokens(result.usage)}</span>
                  </div>
                  {result.catalog.known ? (
                    <p className="text-2xs text-faint">
                      In the current catalog ({result.catalog.total} ids). Request id{" "}
                      <span className="font-mono">{result.requestId ?? "not returned"}</span>.
                    </p>
                  ) : (
                    <p className="text-2xs text-warn">
                      Not in the catalog snapshot ({result.catalog.total} ids
                      {result.catalog.error ? `; ${result.catalog.error}` : ""}). The live
                      request above is what proved the id.
                    </p>
                  )}
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-surface p-3 font-mono text-xs leading-relaxed text-text">
                    {result.text}
                  </pre>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-2xs text-faint">
                    <div className="col-span-2 truncate">
                      <dt className="inline text-muted">endpoint </dt>
                      <dd className="inline font-mono">{result.endpoint}</dd>
                    </div>
                    <div>
                      <dt className="inline text-muted">finish </dt>
                      <dd className="inline font-mono">{result.finishReason ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="inline text-muted">call </dt>
                      <dd className="inline font-mono">{result.callId.slice(0, 8)}</dd>
                    </div>
                  </dl>
                </div>
              ) : failure ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge badge-danger">
                      {failure.httpStatus ? `HTTP ${failure.httpStatus}` : `HTTP ${transportStatus ?? "—"}`}
                    </span>
                    {failure.latencyMs !== null ? (
                      <span className="num text-2xs text-muted">{formatMs(failure.latencyMs)}</span>
                    ) : null}
                    <span className="font-mono text-2xs text-faint">{failure.error.code}</span>
                  </div>
                  <p className="text-sm text-danger">{failure.error.message}</p>
                  {failure.error.envVar ? (
                    <p className="text-2xs text-muted">
                      Missing server variable:{" "}
                      <span className="font-mono text-text">{failure.error.envVar}</span>
                    </p>
                  ) : null}
                  {failure.error.providerBody ? (
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-surface p-3 font-mono text-2xs text-muted">
                      {failure.error.providerBody}
                    </pre>
                  ) : null}
                  <p className="text-2xs text-faint">
                    Recorded as a failed call. Nothing was cached or retried automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-1 py-6 text-center">
                  <p className="text-sm text-muted">No probe has run in this session.</p>
                  <p className="text-2xs text-muted">
                    Send a request to see the model&apos;s actual reply, the HTTP status, latency
                    and reported tokens.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 sm:grid-cols-4">
          <div>
            <p className="label-mono text-faint">Probes</p>
            <p className="num text-sm text-text">{stats.calls}</p>
          </div>
          <div>
            <p className="label-mono text-faint">Succeeded</p>
            <p className="num text-sm text-accent">{stats.succeeded}</p>
          </div>
          <div>
            <p className="label-mono text-faint">Avg latency</p>
            <p className="num text-sm text-text">{formatMs(stats.avgLatencyMs)}</p>
          </div>
          <div>
            <p className="label-mono text-faint">Tokens in / out</p>
            <p className="num text-sm text-text">
              {stats.inputTokens} / {stats.outputTokens}
            </p>
          </div>
        </div>

        <div className="min-w-0">
          <p className="label-mono mb-1.5 text-faint">Recent probes</p>
          {recent.length === 0 ? (
            <p className="text-2xs text-faint">
              No calls stored yet. Each probe is written to <span className="font-mono">provider_calls</span>{" "}
              with its status, latency and usage.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-data w-full min-w-[560px] text-2xs">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Model</th>
                    <th>Status</th>
                    <th>HTTP</th>
                    <th>Latency</th>
                    <th>Tokens</th>
                    <th>Reply / error</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((call) => (
                    <tr key={call.id}>
                      <td className="whitespace-nowrap font-mono text-faint">{formatTime(call.createdAt)}</td>
                      <td className="font-mono">{call.model}</td>
                      <td>
                        <span className={call.ok ? "badge badge-accent" : "badge badge-danger"}>
                          {call.ok ? "ok" : "failed"}
                        </span>
                      </td>
                      <td className="num">{call.httpStatus ?? "—"}</td>
                      <td className="num">{formatMs(call.latencyMs)}</td>
                      <td className="num text-faint">
                        {call.inputTokens ?? "—"} / {call.outputTokens ?? "—"}
                      </td>
                      <td className="max-w-[22rem] truncate text-muted" title={call.ok ? (call.responseText ?? "") : (call.errorText ?? "")}>
                        {call.ok ? call.responseText : call.errorText}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
