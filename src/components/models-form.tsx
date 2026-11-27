"use client";

import { useMemo, useState } from "react";

import { AGENTS } from "@/config/agents";
import { PROVIDER_IDS, PROVIDER_META, type ProviderKey } from "@/config/providers";
import { MODEL_TIERS, type ModelSettings } from "@/config/settings";
import { useOllamaCatalog } from "@/lib/use-ollama-catalog";

const TIER_LABEL: Record<(typeof MODEL_TIERS)[number], string> = {
  fast: "Fast · scouting, copy, QA sweeps",
  build: "Build · code, schema, integration",
  review: "Review · architecture, security, audit",
};

export function ModelsForm({
  initial,
  updatedAt,
}: {
  initial: ModelSettings;
  updatedAt: string | null;
}) {
  const [draft, setDraft] = useState<ModelSettings>(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(updatedAt);
  const catalog = useOllamaCatalog();

  const modelNames = useMemo(
    () => new Set(catalog.models.map((entry) => entry.name)),
    [catalog.models],
  );

  const overrideCount = useMemo(
    () => Object.values(draft.agents).filter((entry) => entry.model.trim().length > 0).length,
    [draft.agents],
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/settings/models", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error?.message ?? "Settings were rejected.");
        return;
      }
      setMessage("Model settings saved. New plans snapshot these models per agent.");
      setSavedAt(payload.updatedAt ?? new Date().toISOString());
    } catch {
      setError("The server did not answer. Your edits are kept on this page.");
    } finally {
      setPending(false);
    }
  }

  function setTier(tier: (typeof MODEL_TIERS)[number], patch: Partial<ModelSettings["tiers"][typeof tier]>) {
    setDraft((current) => ({
      ...current,
      tiers: { ...current.tiers, [tier]: { ...current.tiers[tier], ...patch } },
    }));
  }

  function setAgent(key: string, patch: { provider?: ProviderKey; model?: string }) {
    setDraft((current) => {
      const definition = AGENTS.find((agent) => agent.key === key);
      const fallback = current.tiers[definition?.modelTier ?? "build"];
      const existing = current.agents[key] ?? { provider: fallback.provider, model: "" };
      const next = { ...existing, ...patch };
      // A model id from the live Ollama catalog belongs to Ollama; typing one
      // while another provider is selected would store a mismatched pair.
      if (patch.provider === undefined && next.model.trim() && modelNames.has(next.model.trim())) {
        next.provider = "ollama";
      }
      return { ...current, agents: { ...current.agents, [key]: next } };
    });
  }

  function clearAgent(key: string) {
    setDraft((current) => {
      const next = { ...current.agents };
      delete next[key];
      return { ...current, agents: next };
    });
  }

  return (
    <form onSubmit={save} className="space-y-4" aria-busy={pending}>
      <datalist id="catalog-model-ids">
        {catalog.models.map((entry) => (
          <option key={entry.name} value={entry.name} />
        ))}
      </datalist>

      <div className="panel">
        <div className="panel-head">
          <span className="label-mono text-text">Model tiers</span>
          <span className="num text-2xs text-faint">
            {savedAt ? `saved ${savedAt.replace("T", " ").slice(0, 19)}Z` : "not saved yet"}
          </span>
        </div>
        <div className="divide-y divide-border">
          {MODEL_TIERS.map((tier) => (
            <div key={tier} className="grid gap-3 p-4 sm:grid-cols-[1fr_180px]">
              <div>
                <label htmlFor={`tier-${tier}-model`} className="label-mono text-text">
                  {TIER_LABEL[tier]}
                </label>
                <input
                  id={`tier-${tier}-model`}
                  className="input mt-1.5 font-mono text-sm"
                  value={draft.tiers[tier].model}
                  onChange={(event) => setTier(tier, { model: event.target.value })}
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                  list="catalog-model-ids"
                  placeholder="model id"
                />
              </div>
              <div>
                <label htmlFor={`tier-${tier}-provider`} className="label-mono text-text">
                  Provider
                </label>
                <select
                  id={`tier-${tier}-provider`}
                  className="select mt-1.5"
                  value={draft.tiers[tier].provider}
                  onChange={(event) =>
                    setTier(tier, { provider: event.target.value as ProviderKey })
                  }
                >
                  {PROVIDER_IDS.map((id) => (
                    <option key={id} value={id}>
                      {PROVIDER_META[id].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
        <p className="border-t border-border px-4 py-2 text-2xs text-faint">
          Ollama model ids come from the live catalog (
          {catalog.status === "ready"
            ? `${catalog.total} ids`
            : catalog.status === "error"
              ? "catalog unavailable"
              : "loading…"}
          ). Ids are never inferred from old examples.
        </p>
      </div>

      <div className="panel">
        <div className="panel-head">
          <span className="label-mono text-text">Per-agent overrides</span>
          <span className="num text-2xs text-accent">
            {overrideCount} of {AGENTS.length} set
          </span>
        </div>
        <div className="max-h-[28rem] divide-y divide-border overflow-y-auto">
          {AGENTS.map((agent) => {
            const override = draft.agents[agent.key];
            const tierModel = draft.tiers[agent.modelTier].model;
            const provider = override?.provider ?? draft.tiers[agent.modelTier].provider;
            const model = override?.model ?? "";
            return (
              <div
                key={agent.key}
                className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_150px_128px] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-text">
                    {agent.name}
                    <span className="text-faint"> · {agent.role}</span>
                  </p>
                  <p className="truncate text-2xs text-faint">
                    <span className="font-mono">{agent.key}</span> · tier {agent.modelTier}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor={`agent-${agent.key}-model`} className="sr-only">
                    Model for {agent.name}
                  </label>
                  <input
                    id={`agent-${agent.key}-model`}
                    className="input font-mono text-2xs"
                    value={model}
                    onChange={(event) => setAgent(agent.key, { model: event.target.value })}
                    placeholder={`inherit ${tierModel}`}
                    list="catalog-model-ids"
                    maxLength={80}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {model.trim().length > 0 ? (
                    <button
                      type="button"
                      onClick={() => clearAgent(agent.key)}
                      className="link-underline shrink-0 font-mono text-2xs uppercase tracking-wide text-faint"
                      aria-label={`Clear the model override for ${agent.name}`}
                    >
                      clear
                    </button>
                  ) : null}
                </div>
                <div>
                  <label htmlFor={`agent-${agent.key}-provider`} className="sr-only">
                    Provider for {agent.name}
                  </label>
                  <select
                    id={`agent-${agent.key}-provider`}
                    className="select text-2xs"
                    value={provider}
                    onChange={(event) =>
                      setAgent(agent.key, { provider: event.target.value as ProviderKey })
                    }
                  >
                    {PROVIDER_IDS.map((id) => (
                      <option key={id} value={id}>
                        {PROVIDER_META[id].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
        <p className="border-t border-border px-4 py-2 text-2xs text-faint">
          An empty model inherits the tier. Overrides are resolved when a run is planned and
          snapshotted onto that run, so editing settings never rewrites past runs.
        </p>
      </div>

      <div className="panel">
        <div className="panel-head">
          <label htmlFor="model-max-agents" className="label-mono text-text">
            Default crew cap
          </label>
          <span className="num text-2xs text-accent">{draft.maxAgents} agents</span>
        </div>
        <div className="p-4">
          <input
            id="model-max-agents"
            type="range"
            min={4}
            max={16}
            step={1}
            value={draft.maxAgents}
            onChange={(event) =>
              setDraft((current) => ({ ...current, maxAgents: Number(event.target.value) }))
            }
            className="h-11 w-full accent-[var(--color-accent)]"
          />
          <p className="text-2xs text-faint">
            Prefills the new-build form. Per-run crew size still overrides it.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save model settings"}
        </button>
        <span role="status" aria-live="polite" className="text-xs">
          {error ? <span className="text-danger">{error}</span> : null}
          {message ? <span className="text-accent">{message}</span> : null}
        </span>
      </div>
    </form>
  );
}
