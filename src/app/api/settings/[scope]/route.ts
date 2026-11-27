import { NextResponse } from "next/server";

import {
  SETTINGS_SCOPES,
  settingsSchemas,
  type SettingsScope,
} from "@/config/settings";
import { readSettings, writeSettings } from "@/server/repositories/settings";
import { jsonError, readJson, zodDetails } from "@/server/http";

export const dynamic = "force-dynamic";

function parseScope(value: string): SettingsScope | null {
  return (SETTINGS_SCOPES as readonly string[]).includes(value) ? (value as SettingsScope) : null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ scope: string }> },
) {
  const { scope: raw } = await context.params;
  const scope = parseScope(raw);
  if (!scope) return jsonError(404, `Unknown settings scope "${raw}"`);

  try {
    const stored = await readSettings(scope);
    return NextResponse.json({ scope, ...stored });
  } catch (error) {
    console.error(`[api/settings/${scope}] read failed`, error);
    return jsonError(500, "Could not load settings. Is the database running?");
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ scope: string }> },
) {
  const { scope: raw } = await context.params;
  const scope = parseScope(raw);
  if (!scope) return jsonError(404, `Unknown settings scope "${raw}"`);

  const body = await readJson(request);
  if (body === undefined) {
    return jsonError(415, "Send a JSON body with Content-Type: application/json");
  }

  const parsed = settingsSchemas[scope].safeParse(body);
  if (!parsed.success) return jsonError(400, `Invalid ${scope} settings`, zodDetails(parsed.error));

  try {
    const result = await writeSettings(scope, parsed.data);
    if (!result.ok) {
      return jsonError(400, `Invalid ${scope} settings`, zodDetails(result.error));
    }
    return NextResponse.json({ scope, value: parsed.data, updatedAt: result.updatedAt });
  } catch (error) {
    console.error(`[api/settings/${scope}] write failed`, error);
    return jsonError(500, "Could not save settings");
  }
}
