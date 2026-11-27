import type { Metadata } from "next";

import { ModelsForm } from "@/components/models-form";
import { OllamaProbe } from "@/components/ollama-probe";
import { PageHeader, Section } from "@/components/ui";
import { hasProviderKey } from "@/config/env";
import { PROVIDER_IDS, PROVIDER_META } from "@/config/providers";
import { defaultSettings, type ModelSettings } from "@/config/settings";
import {
  getOllamaConfig,
  ollamaChatEndpoint,
  ollamaTagsUrl,
} from "@/core/providers/ollama";
import type { ProviderCallRecord, ProviderCallStats } from "@/core/types";
import {
  getProviderCallStats,
  listRecentProviderCalls,
} from "@/server/repositories/provider-calls";
import { readSettings } from "@/server/repositories/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Model settings" };

const EMPTY_STATS: ProviderCallStats = {
  calls: 0,
  succeeded: 0,
  failed: 0,
  avgLatencyMs: null,
  lastAt: null,
  inputTokens: 0,
  outputTokens: 0,
};

export default async function ModelSettingsPage() {
  let settings: ModelSettings = defaultSettings("models");
  let updatedAt: string | null = null;
  let warning: string | null = null;
  let recentCalls: ProviderCallRecord[] = [];
  let ollamaStats: ProviderCallStats = EMPTY_STATS;

  try {
    const stored = await readSettings("models");
    settings = stored.value as ModelSettings;
    updatedAt = stored.updatedAt;
  } catch (error) {
    console.error("[settings/models] read failed", error);
    warning = "Stored settings could not be read; environment defaults are shown and saving will fail until the database is back.";
  }

  try {
    const [recent, stats] = await Promise.all([
      listRecentProviderCalls("ollama", 8),
      getProviderCallStats("ollama"),
    ]);
    recentCalls = recent;
    ollamaStats = stats;
  } catch (error) {
    console.error("[settings/models] provider call log read failed", error);
    warning =
      warning ??
      "The provider call log could not be read; the probe still works, but recent calls are hidden.";
  }

  const ollama = getOllamaConfig();
  const ollamaReady = hasProviderKey("ollama");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="STUDIO · MODEL SETTINGS · PROVIDER MAP"
        title="Which model does which job."
        intro="Three tiers cover the crew; any agent can override them. Ollama Cloud runs through the OpenAI-compatible endpoint at ollama.com/v1, and its key is read on the server only. The probe below sends a real request and shows exactly what came back."
      />

      {warning ? (
        <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-2 text-xs text-warn">{warning}</div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <ModelsForm initial={settings} updatedAt={updatedAt} />
        </div>

        <aside className="space-y-4 xl:col-span-4">
          <Section title="Provider keys" code="SEC · 01" bodyClassName="p-4">
            <ul className="space-y-2">
              {PROVIDER_IDS.map((id) => {
                const meta = PROVIDER_META[id];
                const ready = hasProviderKey(id);
                return (
                  <li key={id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 text-sm text-muted">
                      {meta.label}
                      {meta.adapterReady ? null : (
                        <span className="ml-1 text-2xs text-faint">(adapter pending)</span>
                      )}
                    </span>
                    <span className={ready ? "badge badge-accent" : "badge badge-warn"}>
                      {ready ? "present" : "missing"}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 border-t border-border pt-2 text-2xs leading-relaxed text-faint">
              Keys live in <span className="font-mono">.env.local</span> or Settings › Vault and are
              read at call time on the server. The UI only ever sees presence, never the value.
            </p>
          </Section>

          <Section title="Ollama Cloud" code="SEC · 02" bodyClassName="p-4">
            <dl className="space-y-2 text-2xs">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-faint">key</dt>
                <dd className="font-mono text-text">OLLAMA_API_KEY</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-faint">base url</dt>
                <dd className="truncate font-mono text-text">{ollama.baseUrl}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-faint">chat</dt>
                <dd className="truncate font-mono text-text">{ollamaChatEndpoint(ollama.baseUrl)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-faint">timeout</dt>
                <dd className="font-mono text-text">{Math.round(ollama.timeoutMs / 1000)}s</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-faint">default model</dt>
                <dd className="truncate font-mono text-text">{ollama.defaultModel || "not set"}</dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-border pt-2 text-2xs text-faint">
              {ollamaReady
                ? "Key detected. The probe can call the provider."
                : "The probe refuses to invent a response until OLLAMA_API_KEY exists."}
            </p>
            <a
              href="https://ollama.com/settings/keys"
              target="_blank"
              rel="noreferrer"
              className="link-underline mt-2 inline-block font-mono text-2xs uppercase tracking-wide"
            >
              create a key
            </a>
          </Section>

          <Section title="Tier contract" code="STD · 04" bodyClassName="p-4">
            <ul className="space-y-2 text-2xs leading-relaxed text-muted">
              <li>
                <span className="text-text">fast</span> — explore, copy passes, QA sweeps. Cheap and
                parallel-friendly.
              </li>
              <li>
                <span className="text-text">build</span> — code, schema and integration agents. The
                bulk of the crew.
              </li>
              <li>
                <span className="text-text">review</span> — architecture, security and final audit.
                Runs on the finished tree only.
              </li>
            </ul>
            <p className="mt-3 border-t border-border pt-2 text-2xs text-faint">
              Agent overrides win over the tier. Each run stores the resolved provider and model it
              was planned with.
            </p>
          </Section>
        </aside>
      </div>

      <OllamaProbe
        keyPresent={ollamaReady}
        defaultModel={settings.agents["backend-engineer"]?.model || ollama.defaultModel || settings.tiers.build.model}
        chatEndpoint={ollamaChatEndpoint(ollama.baseUrl)}
        catalogUrl={ollamaTagsUrl(ollama.baseUrl)}
        timeoutMs={ollama.timeoutMs}
        recent={recentCalls}
        stats={ollamaStats}
      />
    </div>
  );
}
