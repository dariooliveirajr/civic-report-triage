/**
 * Types and calls for the triage API. The shapes mirror apps/api/src/http;
 * dates arrive as ISO strings.
 */

export type Report = {
  id: string;
  serviceRequestId: string;
  serviceCode: string;
  serviceName: string;
  description: string | null;
  address: string | null;
  district: string | null;
  lat: number | null;
  lon: number | null;
  status: "open" | "closed";
  requestedAt: string;
  updatedAt: string | null;
  mediaUrl: string | null;
  source: string;
  licence: string;
  fetchedAt: string;
};

export type ReportPage = { reports: Report[]; total: number; page: number; pageSize: number };

export type Meta = {
  dataAsOf: string | null;
  source: string;
  sourceUrl: string;
  licence: string;
  licenceUrl: string;
  reportCount: number;
  categories: { name: string; count: number }[];
};

export type GuardVerdict = { verdict: "pass" | "flagged" | "rejected"; findings: string[] };

export type DraftSource = { url: string; title: string; citedText: string; fetchedAt: string };

export type DraftResult =
  | { status: "drafted"; draft: string; sources: DraftSource[]; model: string; guard: GuardVerdict }
  | { status: "rejected"; draft: null; sources: []; guard: GuardVerdict }
  | { status: "no_source" | "refused" | "truncated"; draft: null; sources: [] };

export type ReportFilter = { category?: string; status?: "open" | "closed"; page: number };

export const apiBase = "/api";
export const pageSize = 25;

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

async function requestJson<Body>(path: string, init?: RequestInit): Promise<Body> {
  // An absolute URL: the same origin in the browser, and tests run fetch outside a page.
  const response = await fetch(new URL(`${apiBase}${path}`, window.location.origin), init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(response.status, body?.error ?? `Request failed (${response.status})`);
  }
  return (await response.json()) as Body;
}

export function fetchMeta(): Promise<Meta> {
  return requestJson<Meta>("/meta");
}

export function fetchReports({ category, status, page }: ReportFilter): Promise<ReportPage> {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (category) query.set("category", category);
  if (status) query.set("status", status);
  return requestJson<ReportPage>(`/reports?${query.toString()}`);
}

export function fetchReport(id: string): Promise<{ report: Report }> {
  return requestJson<{ report: Report }>(`/reports/${encodeURIComponent(id)}`);
}

export function requestDraft(id: string): Promise<DraftResult> {
  return requestJson<DraftResult>(`/reports/${encodeURIComponent(id)}/draft`, { method: "POST" });
}

const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export function formatDateTime(isoDate: string): string {
  return dateTimeFormat.format(new Date(isoDate));
}
