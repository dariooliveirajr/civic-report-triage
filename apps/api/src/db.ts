import pg from "pg";
import type { Config } from "./config.js";

/**
 * One pool per process. server.ts creates it and closes it on shutdown;
 * routes and repositories receive it instead of opening connections.
 */
export function createDatabasePool(config: Config): pg.Pool {
  return new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: 10,
    // Fail fast instead of hanging a request while Postgres is unreachable.
    connectionTimeoutMillis: 2_000,
    query_timeout: 2_000,
  });
}

/** True when Postgres answers a trivial query, false on any connection or query error. */
export async function isDatabaseReachable(databasePool: pg.Pool): Promise<boolean> {
  try {
    await databasePool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
