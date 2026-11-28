import { z } from "zod";

import { AGENTS_BY_KEY } from "@/config/agents";
import { PROVIDER_IDS, type ProviderKey } from "@/config/providers";
import type { ModelTier } from "@/core/types";

/**
 * Settings are stored as validated JSON in `app_settings`. Each scope owns one
 * schema; the API rejects anything that does not parse, so the database never
 * holds a half-valid settings document.
 */

const providerEnum = z.enum(PROVIDER_IDS);

const tierSchema = z.object({
  provider: providerEnum,
  model: z
    .string()
    .trim()
    .min(1, "Model id is required")
    .max(80, "Keep the model id under 80 characters"),
});

/**
 * A per-agent override. An empty model id means "inherit the tier default", so
 * saving the form before customising anything stays valid.
 */
const agentOverrideSchema = z.object({
  provider: providerEnum,
  model: z.string().trim().max(80, "Keep the model id under 80 characters").default(""),
});

const agentOverridesSchema = z
  .record(z.string().max(40), agentOverrideSchema)
  .default({})
  .refine(
    (value) => Object.keys(value).every((key) => AGENTS_BY_KEY.has(key)),
    "Unknown agent key in the model overrides",
  );

export const modelSettingsSchema = z.object({
  tiers: z.object({
    fast: tierSchema,
    build: tierSchema,
    review: tierSchema,
  }),
  maxAgents: z.coerce.number().int().min(1).max(16),
  agents: agentOverridesSchema,
});
export type ModelSettings = z.infer<typeof modelSettingsSchema>;

export const MODEL_TIERS = ["fast", "build", "review"] as const;
export type ModelTierKey = (typeof MODEL_TIERS)[number];

/**
 * Ollama Cloud model each agent starts with, one id per agent taken from the
 * live catalog (https://ollama.com/api/tags). Every entry is an agent override,
 * so the crew runs on a spread of models instead of one; clearing an override in
 * Model Settings falls back to that agent's tier model.
 */
export const DEFAULT_AGENT_MODELS: Record<string, string> = {
  strategist: "kimi-k3.1-pro",
  "user-researcher": "deepseek-v4-pro:0813",
  "system-architect": "kimi-k3",
  "ui-designer": "kimi-k3",
  "frontend-engineer": "kimi-k2.7-code",
  "backend-engineer": "kimi-k2.7-code",
  "data-engineer": "deepseek-v4-pro:0813",
  "integration-engineer": "glm-5.3",
  "auth-engineer": "kimi-k3.1-pro",
  copywriter: "glm-5.2",
  "seo-specialist": "gpt-oss:20b",
  "qa-engineer": "deepseek-v4.1-flash",
  "security-reviewer": "kimi-k3.1-pro",
  "performance-engineer": "nemotron-3-super",
  "devops-engineer": "glm-5.3",
  "review-repair": "kimi-k3",
};

for (const key of Object.keys(DEFAULT_AGENT_MODELS)) {
  if (!AGENTS_BY_KEY.has(key)) {
    throw new Error(`Default model set for unknown agent: ${key}`);
  }
}

export type ResolvedAgentModel = {
  provider: ProviderKey;
  model: string;
  source: "agent" | "tier";
};

/** Agent override when it sets a model id, otherwise the tier default. */
export function resolveAgentModel(
  settings: ModelSettings,
  agent: { key: string; modelTier: ModelTier },
): ResolvedAgentModel {
  const override = settings.agents[agent.key];
  if (override && override.model.trim().length > 0) {
    return { provider: override.provider, model: override.model.trim(), source: "agent" };
  }
  const tier = settings.tiers[agent.modelTier];
  return { provider: tier.provider, model: tier.model, source: "tier" };
}

export const deploymentSettingsSchema = z.object({
  target: z.enum(["none", "docker", "github"]),
  projectName: z
    .string()
    .trim()
    .min(1, "Project name is required")
    .max(60, "Keep the project name under 60 characters")
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, numbers and dashes only"),
  productionBranch: z
    .string()
    .trim()
    .min(1, "Branch is required")
    .max(80, "Keep the branch name under 80 characters"),
  repository: z
    .string()
    .trim()
    .max(120, "Keep the repository under 120 characters")
    .regex(/^$|^[\w.-]+\/[\w.-]+$/, "Use owner/name, for example octocat/hello-world")
    .default(""),
  autoDeploy: z.boolean(),
});
export type DeploymentSettings = z.infer<typeof deploymentSettingsSchema>;

const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Timezone is required")
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Use an IANA timezone such as Europe/Berlin");

export const accountSettingsSchema = z.object({
  displayName: z.string().trim().min(1, "Name is required").max(60),
  workspaceName: z.string().trim().min(1, "Workspace name is required").max(60),
  timezone: timezoneSchema,
});
export type AccountSettings = z.infer<typeof accountSettingsSchema>;

export const SETTINGS_SCOPES = ["models", "deployment", "account"] as const;
export type SettingsScope = (typeof SETTINGS_SCOPES)[number];

export type SettingsByScope = {
  models: ModelSettings;
  deployment: DeploymentSettings;
  account: AccountSettings;
};

export const settingsSchemas = {
  models: modelSettingsSchema,
  deployment: deploymentSettingsSchema,
  account: accountSettingsSchema,
} satisfies Record<SettingsScope, z.ZodTypeAny>;

function envModel(name: "FAST" | "BUILD" | "REVIEW", fallback: string): string {
  const value = process.env[`HEXADE_MODEL_${name}`];
  return value && value.trim().length > 0 ? value.trim() : fallback;
}

export function defaultSettings<S extends SettingsScope>(scope: S): SettingsByScope[S] {
  if (scope === "models") {
    return {
      tiers: {
        fast: { provider: "ollama", model: envModel("FAST", "glm-5.3-flash") },
        build: { provider: "ollama", model: envModel("BUILD", "kimi-k2.7-code") },
        review: { provider: "ollama", model: envModel("REVIEW", "kimi-k3.1-pro") },
      },
      maxAgents: Number(process.env.HEXADE_MAX_AGENTS ?? 16),
      agents: Object.fromEntries(
        Object.entries(DEFAULT_AGENT_MODELS).map(([key, model]) => [
          key,
          { provider: "ollama" as const, model },
        ]),
      ),
    } as SettingsByScope[S];
  }
  if (scope === "deployment") {
    return {
      target: "none",
      projectName: "hexade",
      productionBranch: "main",
      repository: "",
      autoDeploy: false,
    } as SettingsByScope[S];
  }
  return {
    displayName: "Workspace owner",
    workspaceName: "Personal workspace",
    timezone: "UTC",
  } as SettingsByScope[S];
}
