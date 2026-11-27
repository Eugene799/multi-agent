import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export type ApiError = {
  error: string;
  details?: Array<{ path: string; message: string }>;
};

export function jsonError(
  status: number,
  error: string,
  details?: ApiError["details"],
): NextResponse<ApiError> {
  return NextResponse.json({ error, ...(details ? { details } : {}) }, { status });
}

export function zodDetails(error: ZodError): ApiError["details"] {
  return error.issues.map((issue) => ({
    path: issue.path.join(".") || "body",
    message: issue.message,
  }));
}

export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) return undefined;
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
