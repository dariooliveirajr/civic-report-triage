import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  decodeSnapshot,
  encodeSnapshot,
  snapshotFormat,
  snapshotVersion,
  type ReportsSnapshot,
} from "../../src/reports/snapshot.js";

function sampleSnapshot(): ReportsSnapshot {
  return {
    format: snapshotFormat,
    version: snapshotVersion,
    createdAt: new Date("2026-12-16T15:00:00Z"),
    importRun: {
      windowStart: new Date("2026-11-16T00:00:00Z"),
      windowEnd: new Date("2026-12-16T00:00:00Z"),
      finishedAt: new Date("2026-12-16T14:58:00Z"),
    },
    reports: [
      {
        serviceRequestId: "12345-2026",
        serviceCode: "011",
        serviceName: "Wilder Müll",
        description: "Sperrmüll am Straßenrand",
        address: "Venloer Str. 1, 50672 Köln - Neustadt/Nord",
        district: "Neustadt/Nord",
        lat: 50.94,
        lon: 6.94,
        status: "open",
        requestedAt: new Date("2026-12-01T08:00:00Z"),
        updatedAt: null,
        mediaUrl: null,
        raw: { service_request_id: "12345-2026" },
        source: "sags-uns.stadt-koeln.de",
        licence: "Datenlizenz Deutschland – Zero – Version 2.0 (dl-de/zero-2-0)",
        fetchedAt: new Date("2026-12-16T14:50:00Z"),
      },
    ],
  };
}

describe("reports snapshot", () => {
  it("survives encoding and decoding, dates included", () => {
    const snapshot = sampleSnapshot();

    expect(decodeSnapshot(encodeSnapshot(snapshot))).toEqual(snapshot);
  });

  it("refuses a file in another format", () => {
    const other = gzipSync(JSON.stringify({ ...sampleSnapshot(), format: "something-else" }));

    expect(() => decodeSnapshot(other)).toThrow();
  });

  it("refuses reports from a source other than Köln", () => {
    const snapshot = sampleSnapshot();
    snapshot.reports[0] = { ...snapshot.reports[0]!, source: "example.org" as never };

    expect(() => decodeSnapshot(encodeSnapshot(snapshot))).toThrow();
  });

  it("refuses a file that is not gzip", () => {
    expect(() => decodeSnapshot(Buffer.from("not gzip"))).toThrow();
  });
});
