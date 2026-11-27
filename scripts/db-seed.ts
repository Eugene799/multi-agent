import { sql } from "drizzle-orm";

import { AGENTS } from "@/config/agents";
import { closeDb, getDb } from "@/db/client";
import { agents } from "@/db/schema";

import { loadLocalEnv } from "./load-env";

loadLocalEnv();

async function main() {
  const db = getDb();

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

  // Remove roster entries that no longer exist in config so the DB mirrors it.
  const keys = AGENTS.map((agent) => agent.key);
  const removed = await db
    .delete(agents)
    .where(sql`${agents.key} not in (${sql.join(keys.map((key) => sql`${key}`), sql`, `)})`)
    .returning({ key: agents.key });

  const result = await db.execute<{ count: number }>(sql`select count(*)::int from agents`);
  const row = result.rows[0];
  console.log(
    `[db:seed] roster synced — ${AGENTS.length} agents in config, ${row?.count ?? 0} in database` +
      (removed.length ? `, removed: ${removed.map((entry) => entry.key).join(", ")}` : ""),
  );
}

main()
  .catch((error) => {
    console.error("[db:seed] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
