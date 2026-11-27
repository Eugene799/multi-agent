import { z } from "zod";

const boolish = z
  .string()
  .optional()
  .transform((value) => value === "1" || value === "true");

const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL must be a postgres:// or postgresql:// connection string",
    ),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_PRODUCT_NAME: z.string().min(1).default("Hexade"),
  HEXADE_MAX_AGENTS: z.coerce.number().int().min(1).max(16).default(16),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().url().optional().or(z.literal("")),
  OLLAMA_API_KEY: z.string().optional(),
  OLLAMA_BASE_URL: z.string().url().optional().or(z.literal("")),
  OLLAMA_MODEL: z.string().optional(),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(60_000),
  HEXADE_MODEL_FAST: z.string().optional(),
  HEXADE_MODEL_BUILD: z.string().optional(),
  HEXADE_MODEL_REVIEW: z.string().optional(),
  EXA_API_KEY: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  VERCEL_TOKEN: z.string().optional(),
  HEXADE_DEBUG: boolish,
});

export type ServerEnv = z.infer<typeof envSchema>;

let cached: ServerEnv | null = null;

/** Test hook: drop the memoised env so a test can change process.env. */
export function resetServerEnvCache(): void {
  cached = null;
}

/**
 * Parsed and validated server environment. Throws one readable error listing
 * every problem instead of failing deeper in the stack.
 */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid environment configuration:\n${problems}\n\nCopy .env.example to .env.local and fill in the required values.`,
    );
  }

  cached = parsed.data;
  return cached;
}

export function getPublicConfig() {
  return {
    productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || "Hexade",
  };
}

export function hasProviderKey(provider: "anthropic" | "openai" | "ollama"): boolean {
  const env = getServerEnv();
  if (provider === "anthropic") return Boolean(env.ANTHROPIC_API_KEY);
  if (provider === "openai") return Boolean(env.OPENAI_API_KEY);
  return Boolean(env.OLLAMA_API_KEY);
}

export function hasConnection(target: "github" | "vercel"): boolean {
  const env = getServerEnv();
  return target === "github" ? Boolean(env.GITHUB_TOKEN) : Boolean(env.VERCEL_TOKEN);
}
