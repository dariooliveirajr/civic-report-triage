import type pg from "pg";
import type { TimeWindow } from "./open311/types.js";

/** Opens a row in reports_import_runs with status "running" and returns its id. */
export async function startImportRun(databasePool: pg.Pool, range: TimeWindow): Promise<string> {
  const result = await databasePool.query<{ id: string }>(
    `INSERT INTO reports_import_runs (window_start, window_end) VALUES ($1, $2) RETURNING id`,
    [range.start, range.end],
  );
  return result.rows[0]!.id;
}

export type ImportRunOutcome = {
  status: "succeeded" | "failed";
  reportsFetched: number;
  reportsUpserted: number;
  error: string | null;
};

export async function finishImportRun(
  databasePool: pg.Pool,
  importRunId: string,
  outcome: ImportRunOutcome,
): Promise<void> {
  await databasePool.query(
    `UPDATE reports_import_runs
        SET finished_at = now(), status = $2, reports_fetched = $3, reports_upserted = $4, error = $5
      WHERE id = $1`,
    [importRunId, outcome.status, outcome.reportsFetched, outcome.reportsUpserted, outcome.error],
  );
}
