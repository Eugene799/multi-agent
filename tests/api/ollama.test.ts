import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

import { POST as probeRoute } from "@/app/api/providers/ollama/test/route";
import { getServerEnv, resetServerEnvCache } from "@/config/env";
import { modelSettingsSchema } from "@/config/settings";
import {
  completeOllama,
  fetchOllamaCatalog,
  resetOllamaCatalogCache,
} from "@/core/providers/ollama";
import { ProviderRequestError } from "@/core/providers/types";
import { closeDb, getDb } from "@/db/client";
import { providerCalls } from "@/db/schema";

const base = "http://localhost:3000";
const createdCallIds: string[] = [];
const originalKey = process.env.OLLAMA_API_KEY;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "x-request-id": "req-test-1" },
  });
}

function chatBody(overrides: Record<string, unknown> = {}) {
  return {
    id: "chatcmpl-test",
    object: "chat.completion",
    model: "gemma4:31b",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: "Reachable. This is gemma4:31b." },
      },
    ],
    usage: { prompt_tokens: 21, completion_tokens: 9, total_tokens: 30 },
    ...overrides,
  };
}

function jsonRequest(body: unknown) {
  return new Request(`${base}/api/providers/ollama/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function useKey(value: string | undefined) {
  if (value === undefined) {
    delete process.env.OLLAMA_API_KEY;
  } else {
    process.env.OLLAMA_API_KEY = value;
  }
  resetServerEnvCache();
}

beforeEach(() => {
  resetOllamaCatalogCache();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  if (createdCallIds.length > 0) {
    await getDb().delete(providerCalls).where(inArray(providerCalls.id, createdCallIds));
  }
  useKey(originalKey);
  await closeDb();
});

describe("ollama adapter", () => {
  it("sends a bearer-authenticated OpenAI-compatible request and reports usage", async () => {
    useKey("test-key");
    const fetchMock = vi.fn(async () => jsonResponse(chatBody()));
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeOllama({
      model: "gemma4:31b",
      messages: [{ role: "user", content: "ping" }],
      maxTokens: 32,
    });

    expect(result.provider).toBe("ollama");
    expect(result.text).toBe("Reachable. This is gemma4:31b.");
    expect(result.httpStatus).toBe(200);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.inputTokens).toBe(21);
    expect(result.outputTokens).toBe(9);
    expect(result.totalTokens).toBe(30);
    expect(result.requestId).toBe("chatcmpl-test");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ollama.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(String(init.body));
    expect(body.stream).toBe(false);
    expect(body.max_tokens).toBe(32);
  });

  it("leaves usage null when the provider does not report it", async () => {
    useKey("test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(chatBody({ usage: undefined }))),
    );

    const result = await completeOllama({
      model: "gemma4:31b",
      messages: [{ role: "user", content: "ping" }],
    });

    expect(result.inputTokens).toBeNull();
    expect(result.outputTokens).toBeNull();
    expect(result.totalTokens).toBeNull();
  });

  it("maps an auth failure to a readable error with status and latency", async () => {
    useKey("bad-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { message: "invalid api key" } }, 401),
      ),
    );

    await expect(
      completeOllama({ model: "gemma4:31b", messages: [{ role: "user", content: "ping" }] }),
    ).rejects.toMatchObject({
      name: "ProviderRequestError",
      code: "http_error",
      httpStatus: 401,
    });

    try {
      await completeOllama({
        model: "gemma4:31b",
        messages: [{ role: "user", content: "ping" }],
      });
    } catch (error) {
      const failure = error as ProviderRequestError;
      expect(failure.message).toContain("OLLAMA_API_KEY");
      expect(failure.message).toContain("invalid api key");
      expect(failure.latencyMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("reports a timeout instead of hanging", async () => {
    useKey("test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );

    await expect(
      completeOllama({ model: "gemma4:31b", messages: [{ role: "user", content: "ping" }] }),
    ).rejects.toMatchObject({ name: "ProviderRequestError", code: "timeout" });
  });

  it("refuses to call without a key", async () => {
    useKey(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      completeOllama({ model: "gemma4:31b", messages: [{ role: "user", content: "ping" }] }),
    ).rejects.toMatchObject({ name: "ProviderNotConfiguredError", code: "missing_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the current catalog from /api/tags", async () => {
    useKey(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          models: [
            { name: "gemma4:31b", modified_at: "2026-11-01T00:00:00Z", details: { family: "gemma" } },
            { name: "glm-5.3" },
          ],
        }),
      ),
    );

    const catalog = await fetchOllamaCatalog();
    expect(catalog.models.map((entry) => entry.name)).toEqual(["gemma4:31b", "glm-5.3"]);
    expect(catalog.source).toBe("https://ollama.com/api/tags");
  });
});

describe("model settings schema", () => {
  const tiers = {
    fast: { provider: "ollama", model: "gemma4:31b" },
    build: { provider: "ollama", model: "glm-5.3" },
    review: { provider: "ollama", model: "kimi-k3" },
  };

  it("accepts ollama models and per-agent overrides", () => {
    const parsed = modelSettingsSchema.safeParse({
      tiers,
      maxAgents: 12,
      agents: { "backend-engineer": { provider: "ollama", model: "kimi-k2.7-code" } },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.agents["backend-engineer"]?.model).toBe("kimi-k2.7-code");
    }
  });

  it("fills overrides with an empty map for older stored documents", () => {
    const parsed = modelSettingsSchema.safeParse({ tiers, maxAgents: 8 });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.agents).toEqual({});
  });

  it("rejects an unknown agent key", () => {
    const parsed = modelSettingsSchema.safeParse({
      tiers,
      maxAgents: 8,
      agents: { "not-an-agent": { provider: "ollama", model: "x" } },
    });
    expect(parsed.success).toBe(false);
  });
});

describe("POST /api/providers/ollama/test", () => {
  it("answers 503 with a clear message when OLLAMA_API_KEY is missing", async () => {
    useKey(undefined);
    const response = await probeRoute(jsonRequest({ model: "gemma4:31b" }));
    const payload = (await response.json()) as {
      ok: boolean;
      keyPresent: boolean;
      error: { code: string; envVar: string };
    };

    expect(response.status).toBe(503);
    expect(payload.ok).toBe(false);
    expect(payload.keyPresent).toBe(false);
    expect(payload.error.code).toBe("missing_key");
    expect(payload.error.envVar).toBe("OLLAMA_API_KEY");
  });

  it("runs a real request path, returns the model reply and stores latency and usage", async () => {
    useKey("test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/tags")) {
          return jsonResponse({ models: [{ name: "gemma4:31b" }] });
        }
        return jsonResponse(chatBody());
      }),
    );

    const response = await probeRoute(
      jsonRequest({ model: "gemma4:31b", prompt: "Probe.", maxTokens: 32 }),
    );
    const payload = (await response.json()) as {
      ok: boolean;
      text: string;
      httpStatus: number;
      latencyMs: number;
      usage: { inputTokens: number; outputTokens: number; totalTokens: number };
      catalog: { known: boolean };
      callId: string;
    };

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.text).toBe("Reachable. This is gemma4:31b.");
    expect(payload.httpStatus).toBe(200);
    expect(payload.usage.totalTokens).toBe(30);
    expect(payload.catalog.known).toBe(true);

    createdCallIds.push(payload.callId);
    const [row] = await getDb()
      .select()
      .from(providerCalls)
      .where(eq(providerCalls.id, payload.callId));
    expect(row?.ok).toBe(true);
    expect(row?.httpStatus).toBe(200);
    expect(row?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(row?.inputTokens).toBe(21);
    expect(row?.outputTokens).toBe(9);
    expect(row?.responseText).toBe("Reachable. This is gemma4:31b.");
    expect(row?.model).toBe("gemma4:31b");
  });

  it("records the provider's failure status instead of inventing a reply", async () => {
    useKey("test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/tags")) return jsonResponse({ models: [{ name: "gemma4:31b" }] });
        return jsonResponse({ error: { message: "model requires more credit" } }, 429);
      }),
    );

    const response = await probeRoute(jsonRequest({ model: "gemma4:31b" }));
    const payload = (await response.json()) as {
      ok: boolean;
      httpStatus: number;
      error: { message: string };
      callId: string;
    };

    expect(response.status).toBe(502);
    expect(payload.ok).toBe(false);
    expect(payload.httpStatus).toBe(429);
    expect(payload.error.message).toContain("rate-limited");
    expect(payload.error.message).toContain("model requires more credit");

    createdCallIds.push(payload.callId);
    const [row] = await getDb()
      .select()
      .from(providerCalls)
      .where(eq(providerCalls.id, payload.callId));
    expect(row?.ok).toBe(false);
    expect(row?.httpStatus).toBe(429);
    expect(row?.errorText).toContain("HTTP 429");
  });

  it("times out using OLLAMA_TIMEOUT_MS", async () => {
    useKey("test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/tags")) return jsonResponse({ models: [] });
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );

    const response = await probeRoute(jsonRequest({ model: "gemma4:31b" }));
    const payload = (await response.json()) as { ok: boolean; error: { code: string }; callId: string };
    expect(response.status).toBe(502);
    expect(payload.error.code).toBe("timeout");

    createdCallIds.push(payload.callId);
  });
});

it("has a 60s default timeout", () => {
  useKey(undefined);
  expect(getServerEnv().OLLAMA_TIMEOUT_MS).toBe(60_000);
});
