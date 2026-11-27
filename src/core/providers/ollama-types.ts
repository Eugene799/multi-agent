/** Client-safe Ollama catalog shapes (no server imports). */
export type OllamaModel = {
  name: string;
  modifiedAt: string | null;
  size: number | null;
  family: string | null;
  parameterSize: string | null;
  quantization: string | null;
};

export type OllamaCatalog = {
  models: OllamaModel[];
  fetchedAt: string;
  source: string;
  cached: boolean;
};

export type OllamaCatalogSummary = {
  known: boolean;
  matchedId: string | null;
  total: number;
  fetchedAt: string | null;
  source: string | null;
  error: string | null;
};

export type OllamaUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
};

export type OllamaProbeSuccess = {
  ok: true;
  provider: string;
  requestedModel: string;
  model: string;
  text: string;
  httpStatus: number;
  latencyMs: number;
  requestId: string | null;
  finishReason: string | null;
  usage: OllamaUsage;
  endpoint: string;
  catalog: OllamaCatalogSummary;
  callId: string;
  createdAt: string;
};

export type OllamaProbeFailure = {
  ok: false;
  keyPresent: boolean;
  model: string;
  endpoint: string;
  httpStatus: number | null;
  latencyMs: number | null;
  error: {
    code: string;
    message: string;
    providerBody?: string | null;
    envVar?: string;
  };
  catalog?: OllamaCatalogSummary;
  callId?: string;
  createdAt?: string;
};
