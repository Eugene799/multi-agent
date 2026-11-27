"use client";

import { useCallback, useEffect, useState } from "react";

import type { OllamaModel } from "@/core/providers/ollama-types";

type CatalogState = {
  status: "idle" | "loading" | "ready" | "error";
  models: OllamaModel[];
  total: number;
  fetchedAt: string | null;
  source: string | null;
  error: string | null;
};

const INITIAL: CatalogState = {
  status: "idle",
  models: [],
  total: 0,
  fetchedAt: null,
  source: null,
  error: null,
};

/**
 * Loads the provider's current model catalog from our own server route. The
 * route is keyless, so ids can be listed before any key exists.
 */
export function useOllamaCatalog() {
  const [state, setState] = useState<CatalogState>(INITIAL);

  const load = useCallback(async () => {
    setState((current) => ({ ...current, status: "loading", error: null }));
    try {
      const response = await fetch("/api/providers/ollama/models", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setState({
          status: "error",
          models: [],
          total: 0,
          fetchedAt: null,
          source: null,
          error: payload?.error?.message ?? "The model catalog could not be read.",
        });
        return;
      }
      setState({
        status: "ready",
        models: Array.isArray(payload.models) ? payload.models : [],
        total: payload.total ?? 0,
        fetchedAt: payload.fetchedAt ?? null,
        source: payload.source ?? null,
        error: null,
      });
    } catch {
      setState({
        status: "error",
        models: [],
        total: 0,
        fetchedAt: null,
        source: null,
        error: "The server did not answer while loading the model catalog.",
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, reload: load };
}
