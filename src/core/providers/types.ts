import type { ModelTier } from "@/core/types";
import type { ProviderKey } from "@/config/providers";

export type Message = { role: "system" | "user" | "assistant"; content: string };

export type CompletionRequest = {
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  /** Per-call override of the adapter timeout, in milliseconds. */
  timeoutMs?: number;
};

export type Usage = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
};

/**
 * Everything a caller needs to account for one provider request: the text, the
 * response status, how long it took and whatever usage the provider reported.
 * Fields a provider does not return stay null — never invented.
 */
export type CompletionResult = {
  provider: ProviderId;
  text: string;
  model: string;
  latencyMs: number;
  httpStatus: number;
  requestId: string | null;
  finishReason: string | null;
  usage: Usage;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
};

/**
 * Provider contract. Every adapter reads its key from the environment at call
 * time and fails loudly when the key is missing — never returns placeholder
 * output.
 */
export interface ModelProvider {
  readonly id: ProviderId;
  isConfigured(): boolean;
  complete(request: CompletionRequest): Promise<CompletionResult>;
}

export type ProviderId = ProviderKey;

export const PROVIDER_ENV_VAR: Record<ProviderId, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  ollama: "OLLAMA_API_KEY",
};

export class ProviderNotConfiguredError extends Error {
  readonly code = "missing_key" as const;

  constructor(readonly provider: ProviderId) {
    super(
      `Provider "${provider}" is not configured. Set ${PROVIDER_ENV_VAR[provider]} in the server environment (see docs/ENVIRONMENT.md).`,
    );
    this.name = "ProviderNotConfiguredError";
  }
}

export type ProviderErrorCode =
  | "timeout"
  | "network_error"
  | "http_error"
  | "invalid_response"
  | "invalid_request";

/**
 * A provider call that was attempted and failed. Carries the HTTP status, the
 * measured latency and the provider's own error text so the UI and the call
 * log can show what actually happened.
 */
export class ProviderRequestError extends Error {
  readonly provider: ProviderId;
  readonly code: ProviderErrorCode;
  readonly httpStatus: number | null;
  readonly latencyMs: number;
  readonly providerBody: string | null;

  constructor(detail: {
    provider: ProviderId;
    code: ProviderErrorCode;
    message: string;
    httpStatus?: number | null;
    latencyMs: number;
    providerBody?: string | null;
  }) {
    super(detail.message);
    this.name = "ProviderRequestError";
    this.provider = detail.provider;
    this.code = detail.code;
    this.httpStatus = detail.httpStatus ?? null;
    this.latencyMs = Math.max(0, Math.round(detail.latencyMs));
    this.providerBody = detail.providerBody ?? null;
  }
}

export function modelTierVariable(tier: ModelTier): string {
  return {
    fast: "HEXADE_MODEL_FAST",
    build: "HEXADE_MODEL_BUILD",
    review: "HEXADE_MODEL_REVIEW",
  }[tier];
}
