import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";

// Invalid input is refused by the route schema before any query runs,
// so these tests need no database (port 1: nothing listens).
const config = loadConfig({
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgres://triage:triage@127.0.0.1:1/triage",
});

describe("report endpoint input validation", () => {
  let databasePool: pg.Pool;
  let fastifyApp: FastifyInstance;

  beforeAll(() => {
    databasePool = createDatabasePool(config);
    fastifyApp = buildApp(config, databasePool);
  });

  afterAll(async () => {
    await fastifyApp.close();
    await databasePool.end();
  });

  it.each([
    "/reports?status=pending",
    "/reports?page=0",
    "/reports?pageSize=1000",
    "/reports/abc",
    "/reports/0",
    "/reports/1;DROP TABLE reports",
  ])("answers 400 to %s", async (url) => {
    const response = await fastifyApp.inject({ method: "GET", url });

    expect(response.statusCode).toBe(400);
  });
});
