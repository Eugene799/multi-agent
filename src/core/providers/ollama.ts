import { getServerEnv } from "@/config/env";

import {
  ProviderNotConfiguredError,
  ProviderRequestError,
  type CompletionRequest,
  type CompletionResult,
  type ModelProvider,
  type ProviderId,
} from "./types";
import type { OllamaCatalog, OllamaModel } from "./ollama-types";

export type { OllamaCatalog, OllamaModel } from "./ollama-types";

/**
 * Ollama Cloud adapter.
 *
 * Chat traffic uses the OpenAI-compatible endpoint (`https://ollama.com/v1`),
 * authenticated with a bearer key. Model discovery uses the public
 * `GET https://ollama.com/api/tags` catalog so identifiers can be checked
 * against what the provider currently serves instead of a hardcoded list.
 *
 * Docs: https://docs.ollama.com/api/authentication.md
 *       https://docs.ollama.com/api/openai-compatibility.md
 */

export const OLLAMA_PROVIDER_ID: ProviderId = "ollama";
export const DEFAULT_OLLAMA_BASE_URL = "https://ollama.com/v1";
export const OLLAMA_CATALOG_TTL_MS = 5 * 60 * 1000;

const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;

export type OllamaConfig = {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  defaultModel: string;
};

export function getOllamaConfig(): OllamaConfig {
  const env = getServerEnv();
  return {
    apiKey: (env.OLLAMA_API_KEY ?? "").trim(),
    baseUrl: (env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, ""),
    timeoutMs: env.OLLAMA_TIMEOUT_MS,
    defaultModel: (env.OLLAMA_MODEL ?? "").trim(),
  };
}

export function isOllamaConfigured(): boolean {
  return getOllamaConfig().apiKey.length > 0;
}

export function ollamaChatEndpoint(baseUrl = getOllamaConfig().baseUrl): string {
  return `${baseUrl}/chat/completions`;
}

/** `https://ollama.com/v1` → `https://ollama.com/api/tags`; same for self-hosted. */
export function ollamaTagsUrl(baseUrl = getOllamaConfig().baseUrl): string {
  return new URL("/api/tags", `${baseUrl}/`).toString();
}

export function isValidModelId(model: string): boolean {
  return MODEL_ID_PATTERN.test(model.trim());
}

type CatalogCache = { url: string; fetchedAt: number; models: OllamaModel[] };

let catalogCache: CatalogCache | null = null;

export function resetOllamaCatalogCache(): void {
  catalogCache = null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}

function parseModels(payload: unknown): OllamaModel[] {
  const body = asRecord(payload);
  const rawModels = Array.isArray(body?.models) ? body.models : [];
  return rawModels.flatMap((entry) => {
    const model = asRecord(entry);
    const name = asString(model?.name);
    if (!model || !name) return [];
    const details = asRecord(model.details);
    return [
      {
        name,
        modifiedAt: asString(model.modified_at),
        size: typeof model.size === "number" ? model.size : null,
        family: asString(details?.family),
        parameterSize: asString(details?.parameter_size),
        quantization: asString(details?.quantization_level),
      },
    ];
  });
}

/**
 * Current model catalog. The tags endpoint is public (no key needed), so this
 * also works as a keyless "does the endpoint exist" check. Cached for 5 min.
 */
export async function fetchOllamaCatalog(options?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<OllamaCatalog> {
  const config = getOllamaConfig();
  const url = ollamaTagsUrl(config.baseUrl);
  const now = Date.now();

  if (!options?.force && catalogCache && catalogCache.url === url) {
    const age = now - catalogCache.fetchedAt;
    if (age < OLLAMA_CATALOG_TTL_MS) {
      return {
        models: catalogCache.models,
        fetchedAt: new Date(catalogCache.fetchedAt).toISOString(),
        source: url,
        cached: true,
      };
    }
  }

  const timeoutMs = options?.timeoutMs ?? Math.min(config.timeoutMs, 15_000);
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const latencyMs = performance.now() - started;
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: timedOut ? "timeout" : "network_error",
      message: timedOut
        ? `The Ollama model catalog did not answer within ${Math.round(timeoutMs / 1000)}s.`
        : `Could not reach ${url}. Check the server's network access and OLLAMA_BASE_URL.`,
      latencyMs,
    });
  }

  const latencyMs = performance.now() - started;
  const text = await response.text();

  if (!response.ok) {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "http_error",
      message: `The Ollama model catalog answered HTTP ${response.status}.`,
      httpStatus: response.status,
      latencyMs,
      providerBody: text.slice(0, 2000),
    });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_response",
      message: "The Ollama model catalog returned a body that is not JSON.",
      httpStatus: response.status,
      latencyMs,
      providerBody: text.slice(0, 2000),
    });
  }

  const models = parseModels(payload);
  catalogCache = { url, fetchedAt: now, models };
  return {
    models,
    fetchedAt: new Date(now).toISOString(),
    source: url,
    cached: false,
  };
}

function describeHttpFailure(status: number, model: string, detail: string | null): string {
  const suffix = detail ? ` Provider said: ${detail}` : "";
  if (status === 401 || status === 403) {
    return `Ollama Cloud rejected this request (HTTP ${status}). Check that OLLAMA_API_KEY is valid and has access to "${model}".${suffix}`;
  }
  if (status === 404) {
    return `Ollama Cloud does not serve the model "${model}" (HTTP 404). Pick an id from the current catalog or check the model's cloud tag.${suffix}`;
  }
  if (status === 429) {
    return `Ollama Cloud rate-limited the request (HTTP 429). Wait a moment and retry.${suffix}`;
  }
  if (status === 502 || status === 503) {
    return `Ollama Cloud could not serve "${model}" (HTTP ${status}). Retry, or choose a smaller model.${suffix}`;
  }
  return `Ollama Cloud answered HTTP ${status} for "${model}".${suffix}`;
}

function extractProviderMessage(body: string): string | null {
  if (!body) return null;
  try {
    const payload = asRecord(JSON.parse(body));
    const error = payload?.error;
    if (typeof error === "string") return error;
    const nested = asRecord(error);
    const message = asString(nested?.message) ?? asString(payload?.message);
    return message;
  } catch {
    return body.slice(0, 400) || null;
  }
}

function extractContent(payload: Record<string, unknown>): string {
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const first = asRecord(choices[0]);
  const message = asRecord(first?.message);
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        const record = asRecord(part);
        return asString(record?.text) ?? "";
      })
      .join("");
  }
  return "";
}

/**
 * One non-streaming chat completion. Measures latency around the whole call,
 * maps provider failures to readable ProviderRequestError instances, and
 * returns usage exactly as reported (null when the provider omits it).
 */
export async function completeOllama(request: CompletionRequest): Promise<CompletionResult> {
  const config = getOllamaConfig();
  if (!config.apiKey) throw new ProviderNotConfiguredError(OLLAMA_PROVIDER_ID);

  const model = (request.model || config.defaultModel).trim();
  if (!model) {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_request",
      message: "No model id was supplied. Set one per agent or in OLLAMA_MODEL.",
      latencyMs: 0,
    });
  }
  if (!isValidModelId(model)) {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_request",
      message: `"${model}" is not a valid Ollama model id.`,
      latencyMs: 0,
    });
  }
  if (request.messages.length === 0) {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_request",
      message: "A completion needs at least one message.",
      latencyMs: 0,
    });
  }

  const url = ollamaChatEndpoint(config.baseUrl);
  const timeoutMs = request.timeoutMs ?? config.timeoutMs;
  const body: Record<string, unknown> = {
    model,
    messages: request.messages,
    stream: false,
  };
  if (request.temperature !== undefined) body.temperature = request.temperature;
  if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens;

  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const latencyMs = performance.now() - started;
    const name = error instanceof Error ? error.name : "";
    const timedOut = name === "TimeoutError" || name === "AbortError";
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: timedOut ? "timeout" : "network_error",
      message: timedOut
        ? `Ollama Cloud did not answer "${model}" within ${Math.round(timeoutMs / 1000)}s.`
        : `Could not reach ${url}. Check the server's network access and OLLAMA_BASE_URL.`,
      latencyMs,
    });
  }

  const latencyMs = performance.now() - started;
  const raw = await response.text();
  const requestId = response.headers.get("x-request-id");

  if (!response.ok) {
    const detail = extractProviderMessage(raw);
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "http_error",
      message: describeHttpFailure(response.status, model, detail),
      httpStatus: response.status,
      latencyMs,
      providerBody: raw.slice(0, 4000),
    });
  }

  let payload: Record<string, unknown> | null = null;
  try {
    payload = asRecord(JSON.parse(raw));
  } catch {
    payload = null;
  }

  if (!payload) {
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_response",
      message: "Ollama Cloud returned a body that is not JSON.",
      httpStatus: response.status,
      latencyMs,
      providerBody: raw.slice(0, 4000),
    });
  }

  const text = extractContent(payload);
  const usage = asRecord(payload.usage);
  const inputTokens =
    asInt(usage?.prompt_tokens) ?? asInt(payload.prompt_eval_count) ?? null;
  const outputTokens =
    asInt(usage?.completion_tokens) ?? asInt(payload.eval_count) ?? null;
  const totalTokens =
    asInt(usage?.total_tokens) ??
    (inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null);

  if (text.length === 0) {
    const failure = extractProviderMessage(raw);
    throw new ProviderRequestError({
      provider: OLLAMA_PROVIDER_ID,
      code: "invalid_response",
      message: failure
        ? `Ollama Cloud returned no text: ${failure}`
        : "Ollama Cloud returned a successful response with no message content.",
      httpStatus: response.status,
      latencyMs,
      providerBody: raw.slice(0, 4000),
    });
  }

  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const finishReason = asString(asRecord(choices[0])?.finish_reason);
  const responseId = asString(payload.id) ?? requestId;

  return {
    provider: OLLAMA_PROVIDER_ID,
    text,
    model: asString(payload.model) ?? model,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    httpStatus: response.status,
    requestId: responseId,
    finishReason,
    usage: { inputTokens, outputTokens, totalTokens },
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

export const ollamaProvider: ModelProvider = {
  id: OLLAMA_PROVIDER_ID,
  isConfigured: isOllamaConfigured,
  complete: completeOllama,
};
