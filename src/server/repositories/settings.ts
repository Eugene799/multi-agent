import { eq } from "drizzle-orm";

import {
  defaultSettings,
  settingsSchemas,
  type SettingsByScope,
  type SettingsScope,
} from "@/config/settings";
import type { AccountSettings, DeploymentSettings, ModelSettings } from "@/config/settings";
import { getDb } from "@/db/client";
import { appSettings } from "@/db/schema";

/**
 * A corrupt or outdated settings row falls back to defaults instead of taking
 * the page down; the next save writes a clean document.
 */
export async function readSettings<S extends SettingsScope>(
  scope: S,
): Promise<{ value: SettingsByScope[S]; updatedAt: string | null }> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, scope)).limit(1);
  if (!row) return { value: defaultSettings(scope), updatedAt: null as string | null };

  const parsed = settingsSchemas[scope].safeParse(row.value);
  return {
    value: (parsed.success ? parsed.data : defaultSettings(scope)) as SettingsByScope[S],
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function writeSettings(scope: SettingsScope, value: unknown) {
  const parsed = settingsSchemas[scope].safeParse(value);
  if (!parsed.success) return { ok: false as const, error: parsed.error };

  const [row] = await getDb()
    .insert(appSettings)
    .values({ key: scope, value: parsed.data as Record<string, unknown> })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: parsed.data as Record<string, unknown>, updatedAt: new Date() },
    })
    .returning();

  return { ok: true as const, updatedAt: row?.updatedAt.toISOString() ?? new Date().toISOString() };
}

export async function getModelSettings(): Promise<ModelSettings> {
  return (await readSettings("models")).value;
}

export async function getDeploymentSettings(): Promise<DeploymentSettings> {
  return (await readSettings("deployment")).value;
}

export async function getAccountSettings(): Promise<AccountSettings> {
  return (await readSettings("account")).value;
}
