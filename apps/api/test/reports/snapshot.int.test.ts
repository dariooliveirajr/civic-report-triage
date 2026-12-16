// Integration test against the Compose database (npm run test:integration).
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { lastSuccessfulImportAt } from "../../src/reports/import-runs.js";
import { importReports } from "../../src/reports/import.js";
import { mapKoelnRecord } from "../../src/reports/open311/koeln.js";
import type { Open311Record } from "../../src/reports/open311/types.js";
import {
  decodeSnapshot,
  encodeSnapshot,
  exportSnapshot,
  loadSnapshot,
} from "../../src/reports/snapshot.js";
import { createDatabasePool } from "../../src/shared/database.js";
import { testConfig } from "../test-database.js";

const fixture: Open311Record[] = JSON.parse(
  readFileSync(new URL("../fixtures/open311/koeln-2026-11-03.json", import.meta.url), "utf8"),
);
const range = { start: new Date("2026-11-03T00:00:00Z"), end: new Date("2026-11-04T00:00:00Z") };

describe("reports snapshot", () => {
  const databasePool: pg.Pool = createDatabasePool(testConfig);

  beforeEach(async () => {
    await databasePool.query("TRUNCATE reports, reports_import_runs");
  });

  afterAll(() => databasePool.end());

  it("refuses to export before any import", async () => {
    await expect(exportSnapshot(databasePool)).rejects.toThrow(/No successful import/);
  });

  it("moves reports and their import time to an empty database, and loading twice adds nothing", async () => {
    await importReports(range, {
      databasePool,
      open311Client: { fetchServiceRequests: async () => fixture },
      mapRecord: mapKoelnRecord,
    });
    const importedAt = await lastSuccessfulImportAt(databasePool);
    const exported = await databasePool.query("SELECT * FROM reports ORDER BY service_request_id");
    const snapshot = decodeSnapshot(encodeSnapshot(await exportSnapshot(databasePool)));

    await databasePool.query("TRUNCATE reports, reports_import_runs");
    const summary = await loadSnapshot(databasePool, snapshot);
    await loadSnapshot(databasePool, snapshot);

    expect(summary.reportsUpserted).toBe(fixture.length);
    expect(summary.dataAsOf).toEqual(importedAt);
    expect(await lastSuccessfulImportAt(databasePool)).toEqual(importedAt);
    const loaded = await databasePool.query("SELECT * FROM reports ORDER BY service_request_id");
    const withoutIds = (rows: Record<string, unknown>[]) =>
      rows.map(({ id: _id, ...rest }) => rest);
    expect(withoutIds(loaded.rows)).toEqual(withoutIds(exported.rows));
    const runs = await databasePool.query("SELECT count(*)::int AS runs FROM reports_import_runs");
    expect(runs.rows[0].runs).toBe(1);
  });
});
