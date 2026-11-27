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
  target: z.enum(["none", "vercel", "github"]),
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
        fast: { provider: "anthropic", model: envModel("FAST", "claude-haiku-4-5") },
        build: { provider: "anthropic", model: envModel("BUILD", "claude-sonnet-4-5") },
        review: { provider: "anthropic", model: envModel("REVIEW", "claude-opus-4-1") },
      },
      maxAgents: Number(process.env.HEXADE_MAX_AGENTS ?? 16),
      agents: {},
    } as SettingsByScope[S];
  }
  if (scope === "deployment") {
    return {
      target: "none",
      projectName: "hexade",
      productionBranch: "main",
      autoDeploy: false,
    } as SettingsByScope[S];
  }
  return {
    displayName: "Workspace owner",
    workspaceName: "Personal workspace",
    timezone: "UTC",
  } as SettingsByScope[S];
}
