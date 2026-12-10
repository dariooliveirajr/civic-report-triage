/** A half-open time range [start, end) sent as start_date and end_date. */
export type TimeWindow = { start: Date; end: Date };

/**
 * One record as the city publishes it. The shape differs per city, so it
 * stays unknown here; a city adapter validates and maps it to a Report.
 * Treated as untrusted input.
 */
export type Open311Record = Record<string, unknown>;

/** Called for every response body, e.g. to keep a raw snapshot on disk. */
export type ResponseListener = (response: {
  window: TimeWindow;
  page: number;
  body: string;
}) => void | Promise<void>;

/**
 * Port to an Open311 GeoReport v2 API (ADR 0003). The HTTP implementation
 * is in client.ts; tests use a fake.
 */
export interface Open311Client {
  /** All records requested in the time range, without duplicates. */
  fetchServiceRequests(range: TimeWindow): Promise<Open311Record[]>;
}
