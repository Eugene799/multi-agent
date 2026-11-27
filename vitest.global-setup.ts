import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { AGENTS } from "./src/config/agents";
import { agents } from "./src/db/schema";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://ubuntu:ubuntu@localhost:5432/hexade_test";

export default async function globalSetup() {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }

  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  const db = drizzle(pool);

  await migrate(db, { migrationsFolder: "db/migrations" });

  for (const agent of AGENTS) {
    await db
      .insert(agents)
      .values({
        key: agent.key,
        name: agent.name,
        role: agent.role,
        discipline: agent.discipline,
        phase: agent.phase,
        modelTier: agent.modelTier,
        description: agent.description,
        capabilities: agent.capabilities,
      })
      .onConflictDoUpdate({
        target: agents.key,
        set: {
          name: agent.name,
          role: agent.role,
          discipline: agent.discipline,
          phase: agent.phase,
          modelTier: agent.modelTier,
          description: agent.description,
          capabilities: agent.capabilities,
          updatedAt: new Date(),
        },
      });
  }

  await pool.end();
}
