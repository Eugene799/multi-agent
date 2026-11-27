/**
 * Client-safe provider catalogue: ids, labels and the environment variable each
 * adapter reads its key from. No keys or server imports live here, so both the
 * settings form and the server registry can share one source of truth.
 */
export const PROVIDER_IDS = ["ollama", "anthropic", "openai"] as const;
export type ProviderKey = (typeof PROVIDER_IDS)[number];

export type ProviderMeta = {
  label: string;
  keyEnv: string;
  keyUrl: string;
  docsUrl: string;
  /** Adapter wired end to end (others still reject calls loudly). */
  adapterReady: boolean;
  note: string;
};

export const PROVIDER_META: Record<ProviderKey, ProviderMeta> = {
  ollama: {
    label: "Ollama Cloud",
    keyEnv: "OLLAMA_API_KEY",
    keyUrl: "https://ollama.com/settings/keys",
    docsUrl: "https://docs.ollama.com/api/introduction.md",
    adapterReady: true,
    note: "OpenAI-compatible at https://ollama.com/v1. Model ids come from the live catalog.",
  },
  anthropic: {
    label: "Anthropic",
    keyEnv: "ANTHROPIC_API_KEY",
    keyUrl: "https://console.anthropic.com/settings/keys",
    docsUrl: "https://docs.anthropic.com/en/api/getting-started",
    adapterReady: false,
    note: "Adapter lands with the execution engine; calls fail loudly until then.",
  },
  openai: {
    label: "OpenAI-compatible",
    keyEnv: "OPENAI_API_KEY",
    keyUrl: "https://platform.openai.com/api-keys",
    docsUrl: "https://platform.openai.com/docs/api-reference",
    adapterReady: false,
    note: "Adapter lands with the execution engine; calls fail loudly until then.",
  },
};

export function providerLabel(id: string): string {
  return PROVIDER_META[id as ProviderKey]?.label ?? id;
}
