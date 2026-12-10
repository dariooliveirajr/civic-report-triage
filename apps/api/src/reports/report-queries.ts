import type pg from "pg";
import type { Report } from "./report.js";

/** A report as the API returns it: the stored row without the raw record. */
export type StoredReport = Omit<Report, "raw"> & { id: string };

export type ReportFilter = {
  category?: string;
  status?: "open" | "closed";
  page: number;
  pageSize: number;
};

const reportColumns = `
  id::text AS "id", service_request_id AS "serviceRequestId", service_code AS "serviceCode",
  service_name AS "serviceName", description, address, district, lat, lon, status,
  requested_at AS "requestedAt", updated_at AS "updatedAt", media_url AS "mediaUrl",
  source, licence, fetched_at AS "fetchedAt"`;

/** One page of reports, newest first, and how many match the filter in total. */
export async function listReports(
  databasePool: pg.Pool,
  { category, status, page, pageSize }: ReportFilter,
): Promise<{ reports: StoredReport[]; total: number }> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (category) {
    values.push(category);
    conditions.push(`service_name = $${values.length}`);
  }
  if (status) {
    values.push(status);
    conditions.push(`status = $${values.length}`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limitPlaceholder = `$${values.length + 1}`;
  const offsetPlaceholder = `$${values.length + 2}`;

  const [rows, count] = await Promise.all([
    databasePool.query<StoredReport>(
      `SELECT ${reportColumns} FROM reports ${where}
        ORDER BY requested_at DESC, id DESC
        LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      [...values, pageSize, (page - 1) * pageSize],
    ),
    databasePool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM reports ${where}`,
      values,
    ),
  ]);
  return { reports: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function getReport(databasePool: pg.Pool, id: string): Promise<StoredReport | null> {
  const result = await databasePool.query<StoredReport>(
    `SELECT ${reportColumns} FROM reports WHERE id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

/** Categories with their report counts, most reports first. */
export async function countReportsByCategory(
  databasePool: pg.Pool,
): Promise<{ name: string; count: number }[]> {
  const result = await databasePool.query<{ name: string; count: number }>(
    `SELECT service_name AS name, count(*)::int AS count FROM reports
      GROUP BY service_name ORDER BY count(*) DESC, service_name`,
  );
  return result.rows;
}
