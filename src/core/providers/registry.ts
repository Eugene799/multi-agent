import { getServerEnv } from "@/config/env";
import { PROVIDER_IDS as PROVIDER_KEYS, type ProviderKey } from "@/config/providers";
import { ollamaProvider } from "@/core/providers/ollama";
import type { ModelProvider, ProviderId } from "@/core/providers/types";

export const PROVIDER_IDS: ProviderId[] = [...PROVIDER_KEYS];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  ollama: "Ollama Cloud",
  anthropic: "Anthropic",
  openai: "OpenAI-compatible",
};

/**
 * Providers with a working adapter. Anthropic and OpenAI-compatible adapters
 * are still stubs; Ollama Cloud is wired end to end in Phase 2.
 */
const ADAPTERS: Partial<Record<ProviderId, ModelProvider>> = {
  ollama: ollamaProvider,
};

export function configuredProviders(): ProviderId[] {
  const env = getServerEnv();
  const configured: ProviderId[] = [];
  if (env.OLLAMA_API_KEY) configured.push("ollama");
  if (env.ANTHROPIC_API_KEY) configured.push("anthropic");
  if (env.OPENAI_API_KEY) configured.push("openai");
  return configured;
}

export function getProvider(id: ProviderId): ModelProvider | null {
  return ADAPTERS[id] ?? null;
}

export function providerHasAdapter(id: ProviderId): boolean {
  return Boolean(ADAPTERS[id]);
}
