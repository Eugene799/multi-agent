import { fetchOllamaCatalog, type OllamaCatalog } from "@/core/providers/ollama";
import { ProviderRequestError } from "@/core/providers/types";

export type CatalogSummary = {
  known: boolean;
  matchedId: string | null;
  total: number;
  fetchedAt: string | null;
  source: string | null;
  error: string | null;
};

/**
 * Checks one model id against the provider's current catalog. Keyless and
 * best-effort: a catalog failure is reported, never thrown, so a probe can
 * still prove the id with a real request.
 */
export async function loadCatalogSummary(model: string): Promise<CatalogSummary> {
  const trimmed = model.trim();
  try {
    const catalog: OllamaCatalog = await fetchOllamaCatalog();
    const exact = catalog.models.find((entry) => entry.name === trimmed);
    const prefix = catalog.models.find((entry) => entry.name.startsWith(`${trimmed}:`));
    const match = exact ?? prefix ?? null;
    return {
      known: Boolean(match),
      matchedId: match?.name ?? null,
      total: catalog.models.length,
      fetchedAt: catalog.fetchedAt,
      source: catalog.source,
      error: null,
    };
  } catch (error) {
    return {
      known: false,
      matchedId: null,
      total: 0,
      fetchedAt: null,
      source: null,
      error:
        error instanceof ProviderRequestError
          ? error.message
          : "The model catalog could not be read.",
    };
  }
}
