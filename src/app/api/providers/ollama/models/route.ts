import { NextResponse } from "next/server";

import {
  fetchOllamaCatalog,
  getOllamaConfig,
  ollamaChatEndpoint,
} from "@/core/providers/ollama";
import { ProviderRequestError } from "@/core/providers/types";

export const dynamic = "force-dynamic";

/**
 * Keyless model discovery: the tags endpoint is public, so the settings screen
 * can list current ids before any key exists. Cached in-process for 5 minutes.
 */
export async function GET() {
  const config = getOllamaConfig();
  try {
    const catalog = await fetchOllamaCatalog();
    return NextResponse.json({
      ok: true,
      models: catalog.models,
      total: catalog.models.length,
      fetchedAt: catalog.fetchedAt,
      source: catalog.source,
      cached: catalog.cached,
      keyPresent: Boolean(config.apiKey),
      defaultModel: config.defaultModel,
      chatEndpoint: ollamaChatEndpoint(config.baseUrl),
    });
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: error.code, message: error.message },
          httpStatus: error.httpStatus,
          latencyMs: error.latencyMs,
          keyPresent: Boolean(config.apiKey),
          chatEndpoint: ollamaChatEndpoint(config.baseUrl),
        },
        { status: 502 },
      );
    }
    console.error("[api/providers/ollama/models] catalog failed", error);
    return NextResponse.json(
      { ok: false, error: { code: "internal", message: "The model catalog could not be read." } },
      { status: 500 },
    );
  }
}
