// Integration test against the Compose database. Needs `docker compose up -d db`
// and `npm run db:migrate`. Run with `npm run test:integration`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/shared/config.js";
import { createDatabasePool } from "../src/shared/database.js";

// CI sets DATABASE_URL; locally the Compose database is the fallback.
const config = loadConfig({
  ...process.env,
  LOG_LEVEL: "silent",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});

describe("Compose database", () => {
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

  it("GET /health answers 200 with db up", async () => {
    const response = await fastifyApp.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok", db: "up" });
  });

  it("has the tables and the vector extension from the migrations", async () => {
    const databaseTablesAndVectorExtension = await databasePool.query<{
      reports: string | null;
      reports_import_runs: string | null;
      service_page_chunks: string | null;
      vector_extension: string | null;
    }>(`
      SELECT
        to_regclass('public.reports') AS reports,
        to_regclass('public.reports_import_runs') AS reports_import_runs,
        to_regclass('public.service_page_chunks') AS service_page_chunks,
        (SELECT extname FROM pg_extension WHERE extname = 'vector') AS vector_extension
    `);

    const [migrationCheck] = databaseTablesAndVectorExtension.rows;
    expect(migrationCheck).toEqual({
      reports: "reports",
      reports_import_runs: "reports_import_runs",
      service_page_chunks: "service_page_chunks",
      vector_extension: "vector",
    });
  });
});
