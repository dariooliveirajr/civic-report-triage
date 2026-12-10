import type pg from "pg";
import type { Report } from "./report.js";

/**
 * Inserts reports or updates the stored row with the same Köln id, so a
 * re-import of a window never duplicates. Returns the number of rows written.
 */
export async function upsertReports(databasePool: pg.Pool, reports: Report[]): Promise<number> {
  if (reports.length === 0) return 0;
  const client = await databasePool.connect();
  try {
    await client.query("BEGIN");
    let written = 0;
    for (const report of reports) {
      const result = await client.query(
        `INSERT INTO reports (
           service_request_id, service_code, service_name, description, address, district,
           lat, lon, status, requested_at, updated_at, media_url, raw, source, licence, fetched_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (service_request_id) DO UPDATE SET
           service_code = EXCLUDED.service_code,
           service_name = EXCLUDED.service_name,
           description  = EXCLUDED.description,
           address      = EXCLUDED.address,
           district     = EXCLUDED.district,
           lat          = EXCLUDED.lat,
           lon          = EXCLUDED.lon,
           status       = EXCLUDED.status,
           requested_at = EXCLUDED.requested_at,
           updated_at   = EXCLUDED.updated_at,
           media_url    = EXCLUDED.media_url,
           raw          = EXCLUDED.raw,
           source       = EXCLUDED.source,
           licence      = EXCLUDED.licence,
           fetched_at   = EXCLUDED.fetched_at`,
        [
          report.serviceRequestId,
          report.serviceCode,
          report.serviceName,
          report.description,
          report.address,
          report.district,
          report.lat,
          report.lon,
          report.status,
          report.requestedAt,
          report.updatedAt,
          report.mediaUrl,
          report.raw,
          report.source,
          report.licence,
          report.fetchedAt,
        ],
      );
      written += result.rowCount ?? 0;
    }
    await client.query("COMMIT");
    return written;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
