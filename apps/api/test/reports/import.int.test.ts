// Integration test against the Compose database (npm run test:integration).
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { importReports } from "../../src/reports/import.js";
import { mapKoelnRecord } from "../../src/reports/open311/koeln.js";
import type { Open311Client, Open311Record } from "../../src/reports/open311/types.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";

const config = loadConfig({
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});
const fixture: Open311Record[] = JSON.parse(
  readFileSync(new URL("../fixtures/open311/koeln-2026-11-03.json", import.meta.url), "utf8"),
);
const range = { start: new Date("2026-11-03T00:00:00Z"), end: new Date("2026-11-04T00:00:00Z") };

/** Fake Köln: the fixture plus one record that cannot be mapped. */
const fakeKoeln: Open311Client = {
  fetchServiceRequests: async () => [...fixture, { service_request_id: "broken-2026" }],
};

describe("importReports", () => {
  const databasePool: pg.Pool = createDatabasePool(config);

  beforeEach(async () => {
    await databasePool.query("TRUNCATE reports, reports_import_runs");
  });

  afterAll(() => databasePool.end());

  it("upserts the reports and logs a succeeded run", async () => {
    const summary = await importReports(range, {
      databasePool,
      open311Client: fakeKoeln,
      mapRecord: mapKoelnRecord,
    });

    expect(summary).toEqual({
      status: "succeeded",
      reportsFetched: 6,
      reportsUpserted: 5,
      reportsSkipped: 1,
      error: null,
    });
    const runs = await databasePool.query(
      "SELECT status, reports_fetched, reports_upserted, finished_at IS NOT NULL AS finished FROM reports_import_runs",
    );
    expect(runs.rows).toEqual([
      { status: "succeeded", reports_fetched: 6, reports_upserted: 5, finished: true },
    ]);
  });

  it("is idempotent: a rerun updates rows instead of adding them", async () => {
    const dependencies = { databasePool, open311Client: fakeKoeln, mapRecord: mapKoelnRecord };
    await importReports(range, dependencies);
    await importReports(range, dependencies);

    const counts = await databasePool.query<{ reports: string; runs: string }>(
      "SELECT (SELECT count(*) FROM reports) AS reports, (SELECT count(*) FROM reports_import_runs) AS runs",
    );
    expect(counts.rows[0]).toEqual({ reports: "5", runs: "2" });
  });

  it("logs a failed run with the error when Köln does not answer", async () => {
    const summary = await importReports(range, {
      databasePool,
      open311Client: {
        fetchServiceRequests: async () => {
          throw new Error("504 Gateway Timeout");
        },
      },
      mapRecord: mapKoelnRecord,
    });

    expect(summary.status).toBe("failed");
    const runs = await databasePool.query("SELECT status, error FROM reports_import_runs");
    expect(runs.rows).toEqual([{ status: "failed", error: "504 Gateway Timeout" }]);
  });
});
