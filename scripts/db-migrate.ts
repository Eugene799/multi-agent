import { migrate } from "drizzle-orm/node-postgres/migrator";

import { closeDb, getDb, getPool } from "@/db/client";

import { loadLocalEnv } from "./load-env";

loadLocalEnv();

async function main() {
  const migrationsFolder = new URL("../db/migrations", import.meta.url).pathname;
  console.log(`[db:migrate] applying ${migrationsFolder}`);
  await migrate(getDb(), { migrationsFolder });
  const result = await getPool().query<{ tables: number }>(
    "select count(*)::int as tables from information_schema.tables where table_schema = 'public'",
  );
  console.log(`[db:migrate] done — public schema tables: ${result.rows[0]?.tables ?? "?"}`);
}

main()
  .catch((error) => {
    console.error("[db:migrate] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
