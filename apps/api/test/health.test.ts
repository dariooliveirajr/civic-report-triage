import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { buildApp } from "../src/app.js";
import type { Config } from "../src/shared/config.js";
import { createDatabasePool } from "../src/shared/database.js";

// Port 1 on this machine: nothing listens, so the connection is refused at once.
// The "db up" case runs against the Compose database in db.int.test.ts.
const unreachableDatabaseConfig: Config = {
  HOST: "127.0.0.1",
  PORT: 3000,
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgres://triage:triage@127.0.0.1:1/triage",
};

describe("GET /health", () => {
  let fastifyApp: FastifyInstance;
  let databasePool: pg.Pool;

  afterEach(async () => {
    await fastifyApp.close();
    await databasePool.end();
  });

  it("answers 503 with db down when Postgres is unreachable", async () => {
    databasePool = createDatabasePool(unreachableDatabaseConfig);
    fastifyApp = buildApp(unreachableDatabaseConfig, databasePool);

    const response = await fastifyApp.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "error", db: "down" });
  });
});
