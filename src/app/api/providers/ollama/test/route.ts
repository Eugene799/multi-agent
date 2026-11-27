import { NextResponse } from "next/server";
import { z } from "zod";

import {
  completeOllama,
  getOllamaConfig,
  isValidModelId,
  ollamaChatEndpoint,
} from "@/core/providers/ollama";
import {
  ProviderNotConfiguredError,
  ProviderRequestError,
} from "@/core/providers/types";
import { jsonError, readJson, zodDetails } from "@/server/http";
import { recordProviderCall } from "@/server/repositories/provider-calls";
import { loadCatalogSummary } from "@/server/providers/catalog-summary";

export const dynamic = "force-dynamic";

const probeSchema = z.object({
  model: z.string().trim().max(80).optional(),
  prompt: z.string().trim().max(2000).optional(),
  maxTokens: z.coerce.number().int().min(8).max(1024).optional(),
});

const DEFAULT_PROMPT =
  "Reply in one short sentence confirming you received this probe, and state which model you are.";

/**
 * Server-side connection test. The key is read from the environment here and
 * never leaves the server: the response carries only the model's answer, the
 * HTTP status, latency and usage.
 */
export async function POST(request: Request) {
  const body = await readJson(request);
  const parsed = probeSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError(400, "Invalid probe request", zodDetails(parsed.error));
  }

  const config = getOllamaConfig();
  const model = (parsed.data.model || config.defaultModel).trim();
  const endpoint = ollamaChatEndpoint(config.baseUrl);

  if (!config.apiKey) {
    return NextResponse.json(
      {
        ok: false,
        keyPresent: false,
        model,
        endpoint,
        error: {
          code: "missing_key",
          message:
            "OLLAMA_API_KEY is not set on the server. Add it in Settings > Vault (or .env.local), restart, then run the probe again.",
          envVar: "OLLAMA_API_KEY",
        },
      },
      { status: 503 },
    );
  }

  if (!model) {
    return jsonError(400, "Choose a model id, or set OLLAMA_MODEL on the server.");
  }
  if (!isValidModelId(model)) {
    return jsonError(400, `"${model}" is not a valid model id.`);
  }

  const catalog = await loadCatalogSummary(model);

  try {
    const result = await completeOllama({
      model,
      temperature: 0,
      maxTokens: parsed.data.maxTokens ?? 160,
      messages: [
        {
          role: "system",
          content:
            "You are the connectivity probe for Hexade, a multi-agent build platform. Answer briefly and plainly.",
        },
        { role: "user", content: parsed.data.prompt || DEFAULT_PROMPT },
      ],
    });

    const call = await recordProviderCall({
      provider: result.provider,
      model: result.model,
      endpoint,
      purpose: "connection_test",
      ok: true,
      httpStatus: result.httpStatus,
      latencyMs: result.latencyMs,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      totalTokens: result.totalTokens,
      requestId: result.requestId,
      finishReason: result.finishReason,
      responseText: result.text,
    });

    return NextResponse.json({
      ok: true,
      provider: result.provider,
      requestedModel: model,
      model: result.model,
      text: result.text,
      httpStatus: result.httpStatus,
      latencyMs: result.latencyMs,
      requestId: result.requestId,
      finishReason: result.finishReason,
      usage: result.usage,
      endpoint,
      catalog,
      callId: call.id,
      createdAt: call.createdAt,
    });
  } catch (error) {
    if (error instanceof ProviderNotConfiguredError) {
      return NextResponse.json(
        {
          ok: false,
          keyPresent: false,
          model,
          endpoint,
          error: { code: "missing_key", message: error.message, envVar: "OLLAMA_API_KEY" },
        },
        { status: 503 },
      );
    }

    if (error instanceof ProviderRequestError) {
      const call = await recordProviderCall({
        provider: error.provider,
        model,
        endpoint,
        purpose: "connection_test",
        ok: false,
        httpStatus: error.httpStatus,
        latencyMs: error.latencyMs,
        errorText: error.message,
      });

      return NextResponse.json(
        {
          ok: false,
          keyPresent: true,
          model,
          endpoint,
          httpStatus: error.httpStatus,
          latencyMs: error.latencyMs,
          error: {
            code: error.code,
            message: error.message,
            providerBody: error.providerBody,
          },
          catalog,
          callId: call.id,
          createdAt: call.createdAt,
        },
        { status: error.code === "invalid_request" ? 400 : 502 },
      );
    }

    console.error("[api/providers/ollama/test] probe failed", error);
    return jsonError(500, "The probe failed before Ollama answered. Check the server logs.");
  }
}
