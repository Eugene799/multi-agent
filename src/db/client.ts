import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getServerEnv } from "@/config/env";
import * as schema from "@/db/schema";

type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __hexadePool?: Pool;
  __hexadeDb?: Database;
};

export function getPool(): Pool {
  if (!globalForDb.__hexadePool) {
    const env = getServerEnv();
    globalForDb.__hexadePool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 10_000,
    });
  }
  return globalForDb.__hexadePool;
}

export function getDb(): Database {
  if (!globalForDb.__hexadeDb) {
    globalForDb.__hexadeDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__hexadeDb;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__hexadePool) {
    await globalForDb.__hexadePool.end();
    globalForDb.__hexadePool = undefined;
    globalForDb.__hexadeDb = undefined;
  }
}
