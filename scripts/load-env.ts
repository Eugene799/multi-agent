import { existsSync } from "node:fs";

/**
 * Loads local env files for scripts that run outside Next.js (tsx, drizzle-kit).
 * Existing process env always wins.
 */
export function loadLocalEnv(): void {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}
