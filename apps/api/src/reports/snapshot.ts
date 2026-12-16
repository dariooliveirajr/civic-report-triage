import { gunzipSync, gzipSync } from "node:zlib";
import type pg from "pg";
import * as zod from "zod";
import { koelnSource } from "./open311/koeln.js";
import { upsertReports } from "./repository.js";

/**
 * A reports snapshot: every stored report plus when it was imported, as one
 * gzipped JSON file. Köln's report site does not answer cloud servers, so the
 * import runs on a machine it does answer and the server loads the snapshot
 * (ADR 0008). Only reports go in: they are open data (dl-de/zero-2-0). Service
 * page text is © Stadt Köln and is not republished.
 */
export const snapshotFormat = "civic-report-triage/reports-snapshot";
export const snapshotVersion = 1;

/** Where `npm run publish-snapshot` puts the file and the server job fetches it. */
export const snapshotReleaseTag = "reports-snapshot";
export const snapshotFileName = "reports-snapshot.json.gz";
export const snapshotUrl = `https://github.com/dariooliveirajr/civic-report-triage/releases/download/${snapshotReleaseTag}/${snapshotFileName}`;

const isoDate = zod.iso.datetime({ offset: true }).transform((text) => new Date(text));

const reportSchema = zod.object({
  serviceRequestId: zod.string().min(1).max(100),
  serviceCode: zod.string().max(100),
  serviceName: zod.string().min(1).max(300),
  description: zod.string().max(20_000).nullable(),
  address: zod.string().max(1_000).nullable(),
  district: zod.string().max(300).nullable(),
  lat: zod.number().nullable(),
  lon: zod.number().nullable(),
  status: zod.enum(["open", "closed"]),
  requestedAt: isoDate,
  updatedAt: isoDate.nullable(),
  mediaUrl: zod.string().max(2_000).nullable(),
  raw: zod.record(zod.string(), zod.unknown()),
  // Only Köln is a source (CLAUDE.md); a snapshot from anywhere else is refused.
  source: zod.literal(koelnSource.source),
  licence: zod.string().min(1).max(300),
  fetchedAt: isoDate,
});

const snapshotSchema = zod.object({
  format: zod.literal(snapshotFormat),
  version: zod.literal(snapshotVersion),
  createdAt: isoDate,
  importRun: zod.object({
    windowStart: isoDate,
    windowEnd: isoDate,
    /** When the import finished on the machine that made the snapshot: the "data as of" time. */
    finishedAt: isoDate,
  }),
  reports: zod.array(reportSchema).max(200_000),
});

export type ReportsSnapshot = zod.infer<typeof snapshotSchema>;

export function encodeSnapshot(snapshot: ReportsSnapshot): Buffer {
  return gzipSync(JSON.stringify(snapshot));
}

/** Unzips and validates a snapshot. It comes over the network, so nothing is trusted unchecked. */
export function decodeSnapshot(compressed: Buffer): ReportsSnapshot {
  const text = gunzipSync(compressed, { maxOutputLength: 200 * 1024 * 1024 }).toString("utf8");
  return snapshotSchema.parse(JSON.parse(text));
}

/** Reads every stored report and the span and time of the successful imports. */
export async function exportSnapshot(
  databasePool: pg.Pool,
  now: () => Date = () => new Date(),
): Promise<ReportsSnapshot> {
  const runs = await databasePool.query<{
    window_start: Date | null;
    window_end: Date | null;
    finished_at: Date | null;
  }>(
    `SELECT min(window_start) AS window_start, max(window_end) AS window_end, max(finished_at) AS finished_at
       FROM reports_import_runs WHERE status = 'succeeded'`,
  );
  const run = runs.rows[0];
  if (!run?.finished_at || !run.window_start || !run.window_end) {
    throw new Error("No successful import yet: run npm run import-reports first.");
  }

  // Rows are typed as the snapshot's reports; decodeSnapshot checks the source on the way in.
  const rows = await databasePool.query<ReportsSnapshot["reports"][number]>(
    `SELECT service_request_id AS "serviceRequestId", service_code AS "serviceCode",
            service_name AS "serviceName", description, address, district, lat, lon, status,
            requested_at AS "requestedAt", updated_at AS "updatedAt", media_url AS "mediaUrl",
            raw, source, licence, fetched_at AS "fetchedAt"
       FROM reports ORDER BY requested_at, service_request_id`,
  );

  return {
    format: snapshotFormat,
    version: snapshotVersion,
    createdAt: now(),
    importRun: {
      windowStart: run.window_start,
      windowEnd: run.window_end,
      finishedAt: run.finished_at,
    },
    reports: rows.rows,
  };
}

export type SnapshotLoadSummary = { reportsUpserted: number; dataAsOf: Date };

/**
 * Upserts the snapshot's reports and records one succeeded import run with
 * the snapshot's own import time, so "data as of" stays honest. Loading the
 * same snapshot again changes nothing but the upserts.
 */
export async function loadSnapshot(
  databasePool: pg.Pool,
  snapshot: ReportsSnapshot,
): Promise<SnapshotLoadSummary> {
  const reportsUpserted = await upsertReports(databasePool, snapshot.reports);
  const { windowStart, windowEnd, finishedAt } = snapshot.importRun;
  await databasePool.query(
    `INSERT INTO reports_import_runs
       (started_at, finished_at, window_start, window_end, status, reports_fetched, reports_upserted)
     SELECT $1, $1, $2, $3, 'succeeded', $4, $5
      WHERE NOT EXISTS (
        SELECT 1 FROM reports_import_runs
         WHERE status = 'succeeded' AND finished_at = $1 AND window_start = $2 AND window_end = $3)`,
    [finishedAt, windowStart, windowEnd, snapshot.reports.length, reportsUpserted],
  );
  return { reportsUpserted, dataAsOf: finishedAt };
}
