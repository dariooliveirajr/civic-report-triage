import type pg from "pg";
import { finishImportRun, startImportRun, type ImportRunOutcome } from "./import-runs.js";
import type { Open311Client, Open311Record, TimeWindow } from "./open311/types.js";
import { splitIntoWindows } from "./open311/windows.js";
import type { MappingResult } from "./report.js";
import { upsertReports } from "./repository.js";

export type ImportDependencies = {
  databasePool: pg.Pool;
  open311Client: Open311Client;
  mapRecord: (record: Open311Record, fetchedAt: Date) => MappingResult;
  now?: () => Date;
  log?: (message: string) => void;
};

export type ImportSummary = ImportRunOutcome & { reportsSkipped: number };

/**
 * Imports all reports requested in the range and logs one import run.
 * Works one week at a time and upserts after each week, so a failure late
 * in a long range keeps what was already imported; a rerun is safe.
 */
export async function importReports(
  range: TimeWindow,
  {
    databasePool,
    open311Client,
    mapRecord,
    now = () => new Date(),
    log = () => {},
  }: ImportDependencies,
): Promise<ImportSummary> {
  const importRunId = await startImportRun(databasePool, range);
  const summary: ImportSummary = {
    status: "succeeded",
    reportsFetched: 0,
    reportsUpserted: 0,
    reportsSkipped: 0,
    error: null,
  };

  try {
    for (const week of splitIntoWindows(range, 7)) {
      const records = await open311Client.fetchServiceRequests(week);
      const fetchedAt = now();
      const reports = [];
      for (const record of records) {
        const result = mapRecord(record, fetchedAt);
        if (result.mapped) {
          reports.push(result.report);
        } else {
          summary.reportsSkipped += 1;
          log(`Skipped ${result.serviceRequestId ?? "a record without id"}: ${result.problem}`);
        }
      }
      summary.reportsFetched += records.length;
      summary.reportsUpserted += await upsertReports(databasePool, reports);
      log(
        `${week.start.toISOString().slice(0, 10)}–${week.end.toISOString().slice(0, 10)}: ` +
          `${records.length} fetched, ${reports.length} upserted`,
      );
    }
  } catch (error) {
    summary.status = "failed";
    summary.error = error instanceof Error ? error.message : String(error);
  }

  await finishImportRun(databasePool, importRunId, summary);
  return summary;
}
