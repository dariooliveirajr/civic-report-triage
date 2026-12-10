// Integration test against the Compose database (npm run test:integration).
import { readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { finishImportRun, startImportRun } from "../../src/reports/import-runs.js";
import { mapKoelnRecord } from "../../src/reports/open311/koeln.js";
import type { Open311Record } from "../../src/reports/open311/types.js";
import type { Report } from "../../src/reports/report.js";
import { upsertReports } from "../../src/reports/repository.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";

const config = loadConfig({
  ...process.env,
  LOG_LEVEL: "silent",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});
const fixture: Open311Record[] = JSON.parse(
  readFileSync(new URL("../fixtures/open311/koeln-2026-11-03.json", import.meta.url), "utf8"),
);
const reports: Report[] = fixture.flatMap((record) => {
  const result = mapKoelnRecord(record, new Date("2026-12-10T12:00:00Z"));
  return result.mapped ? [result.report] : [];
});

describe("report read endpoints", () => {
  const databasePool = createDatabasePool(config);
  let fastifyApp: FastifyInstance;

  beforeAll(async () => {
    await databasePool.query("TRUNCATE reports, reports_import_runs");
    await upsertReports(databasePool, reports);
    const importRunId = await startImportRun(databasePool, {
      start: new Date("2026-11-03T00:00:00Z"),
      end: new Date("2026-11-04T00:00:00Z"),
    });
    await finishImportRun(databasePool, importRunId, {
      status: "succeeded",
      reportsFetched: reports.length,
      reportsUpserted: reports.length,
      error: null,
    });
    fastifyApp = buildApp(config, databasePool);
  });

  afterAll(async () => {
    await fastifyApp.close();
    await databasePool.end();
  });

  it("GET /reports lists all reports, newest first, with the total", async () => {
    const response = await fastifyApp.inject({ method: "GET", url: "/reports" });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toMatchObject({ total: 5, page: 1, pageSize: 25 });
    const times = body.reports.map((report: { requestedAt: string }) => report.requestedAt);
    expect(times).toEqual([...times].sort().reverse());
    expect(body.reports[0]).not.toHaveProperty("raw");
  });

  it("GET /reports pages through the list", async () => {
    const response = await fastifyApp.inject({ method: "GET", url: "/reports?page=2&pageSize=2" });

    expect(response.json()).toMatchObject({ total: 5, page: 2, pageSize: 2 });
    expect(response.json().reports).toHaveLength(2);
  });

  it("GET /reports filters by category and status", async () => {
    const byCategory = await fastifyApp.inject({
      method: "GET",
      url: `/reports?category=${encodeURIComponent("Gully verstopft")}`,
    });
    const byStatus = await fastifyApp.inject({ method: "GET", url: "/reports?status=open" });

    expect(
      byCategory
        .json()
        .reports.every(({ serviceName }: Report) => serviceName === "Gully verstopft"),
    ).toBe(true);
    expect(byStatus.json().reports.every(({ status }: Report) => status === "open")).toBe(true);
    expect(byStatus.json().total).toBe(1);
  });

  it("GET /reports/:id returns the report with the pass-through classification", async () => {
    const list = await fastifyApp.inject({ method: "GET", url: "/reports?pageSize=1" });
    const { id, serviceRequestId } = list.json().reports[0];

    const response = await fastifyApp.inject({ method: "GET", url: `/reports/${id}` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      report: { id, serviceRequestId, source: "sags-uns.stadt-koeln.de" },
      classification: {},
    });
  });

  it("GET /reports/:id answers 404 for an unknown id", async () => {
    const response = await fastifyApp.inject({ method: "GET", url: "/reports/999999999" });

    expect(response.statusCode).toBe(404);
  });

  it("GET /meta gives the data-as-of time, source, licence and categories", async () => {
    const response = await fastifyApp.inject({ method: "GET", url: "/meta" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      dataAsOf: expect.any(String),
      source: "sags-uns.stadt-koeln.de",
      licence: expect.stringMatching(/dl-de\/zero-2-0/),
      reportCount: 5,
      categories: expect.arrayContaining([{ name: "Gully verstopft", count: 1 }]),
    });
  });
});
