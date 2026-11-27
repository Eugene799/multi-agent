import { migrate } from "drizzle-orm/node-postgres/migrator";

import { closeDb, getDb, getPool } from "@/db/client";

import { loadLocalEnv } from "./load-env";

loadLocalEnv();

/** Development helper: wipe all Hexade data and re-apply migrations + seed. */
async function main() {
  const pool = getPool();
  const url = new URL(process.env.DATABASE_URL ?? "");
  console.log(`[db:reset] target database: ${url.pathname.replace("/", "")}`);

  await pool.query("drop table if exists run_agents cascade");
  await pool.query("drop table if exists runs cascade");
  await pool.query("drop table if exists agents cascade");
  await pool.query("drop schema if exists drizzle cascade");

  await migrate(getDb(), { migrationsFolder: new URL("../db/migrations", import.meta.url).pathname });
  console.log("[db:reset] schema recreated; run `npm run db:seed` next");
}

main()
  .catch((error) => {
    console.error("[db:reset] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
