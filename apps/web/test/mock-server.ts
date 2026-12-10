import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { Meta, Report } from "../src/api.js";

export const sampleReport: Report = {
  id: "7",
  serviceRequestId: "2026-11-03-1234",
  serviceCode: "011",
  serviceName: "Wilder Müll",
  description: "Sperrmüll an der Ecke, seit einer Woche.",
  address: "Venloer Str. 1",
  district: "Ehrenfeld",
  lat: 50.94,
  lon: 6.94,
  status: "open",
  requestedAt: "2026-11-03T09:15:00.000Z",
  updatedAt: null,
  mediaUrl: null,
  source: "sags-uns.stadt-koeln.de",
  licence: "dl-de/zero-2-0",
  fetchedAt: "2026-11-25T08:00:00.000Z",
};

export const sampleMeta: Meta = {
  dataAsOf: "2026-11-25T08:00:00.000Z",
  source: "sags-uns.stadt-koeln.de",
  sourceUrl: "https://sags-uns.stadt-koeln.de",
  licence: "dl-de/zero-2-0",
  licenceUrl: "https://www.govdata.de/dl-de/zero-2-0",
  reportCount: 1,
  categories: [{ name: "Wilder Müll", count: 1 }],
};

/** The default API: one report, no draft handler (each test adds its own). */
export const mockServer = setupServer(
  http.get("/api/meta", () => HttpResponse.json(sampleMeta)),
  http.get("/api/reports", () =>
    HttpResponse.json({ reports: [sampleReport], total: 1, page: 1, pageSize: 25 }),
  ),
  http.get("/api/reports/:id", () =>
    HttpResponse.json({ report: sampleReport, classification: {} }),
  ),
);
