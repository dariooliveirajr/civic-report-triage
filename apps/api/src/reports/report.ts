/**
 * One citizen report, as the app stores it (table `reports`). City adapters
 * map their records to this shape; nothing outside an adapter knows a
 * city's field names. Text fields are untrusted input.
 */
export type Report = {
  serviceRequestId: string;
  serviceCode: string;
  serviceName: string;
  description: string | null;
  address: string | null;
  district: string | null;
  lat: number | null;
  lon: number | null;
  status: "open" | "closed";
  requestedAt: Date;
  updatedAt: Date | null;
  mediaUrl: string | null;
  /** The whole original record, so a mapping bug can be fixed without fetching again. */
  raw: Record<string, unknown>;
  source: string;
  licence: string;
  fetchedAt: Date;
};

export type MappingResult =
  | { mapped: true; report: Report }
  | { mapped: false; serviceRequestId: string | null; problem: string };
