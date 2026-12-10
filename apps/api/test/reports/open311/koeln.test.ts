import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { koelnSource, mapKoelnRecord, parseAddress } from "../../../src/reports/open311/koeln.js";
import type { Open311Record } from "../../../src/reports/open311/types.js";

// Five real records from 3 Nov 2026 (Sag's uns, dl-de/zero-2-0).
const fixture: Open311Record[] = JSON.parse(
  readFileSync(new URL("../../fixtures/open311/koeln-2026-11-03.json", import.meta.url), "utf8"),
);
const fetchedAt = new Date("2026-12-10T12:00:00Z");

function mapOrFail(record: Open311Record) {
  const result = mapKoelnRecord(record, fetchedAt);
  if (!result.mapped) throw new Error(result.problem);
  return result.report;
}

describe("mapKoelnRecord", () => {
  it("maps a full record to a Report with provenance", () => {
    const report = mapOrFail(fixture[0]!);

    expect(report).toEqual({
      serviceRequestId: "26267-2026",
      serviceCode: "1.6",
      serviceName: "Gully verstopft",
      description: "Voller Blätter, Regenwasser läuft nicht ab",
      address: "50858 Köln - Junkersdorf, Am Römerhof 12a",
      district: "Junkersdorf",
      lat: 50.936349975974,
      lon: 6.867379300231,
      status: "closed",
      requestedAt: new Date("2026-11-03T07:02:53Z"),
      updatedAt: new Date("2026-12-10T11:27:01Z"),
      mediaUrl: null,
      raw: fixture[0],
      source: "sags-uns.stadt-koeln.de",
      licence: koelnSource.licence,
      fetchedAt,
    });
  });

  it("maps every record of the fixture", () => {
    expect(fixture.map((record) => mapKoelnRecord(record, fetchedAt).mapped)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it("turns a missing description into null", () => {
    expect(mapOrFail(fixture[3]!).description).toBeNull();
  });

  it("turns empty strings and missing optional fields into null", () => {
    const report = mapOrFail({
      service_request_id: "1-2026",
      service_code: "2.4.2",
      service_name: "Defekte Verkehrszeichen",
      status: "open",
      requested_datetime: "2026-11-03T08:02:53+01:00",
      updated_datetime: "",
      media_url: "",
      lat: "",
    });

    expect(report).toMatchObject({
      description: null,
      address: null,
      district: null,
      lat: null,
      lon: null,
      updatedAt: null,
      mediaUrl: null,
    });
  });

  it("refuses a record without its id, category or time, and says why", () => {
    const result = mapKoelnRecord(
      { service_request_id: "2-2026", status: "open", service_code: "1.6" },
      fetchedAt,
    );

    expect(result.mapped).toBe(false);
    expect(result).toMatchObject({ serviceRequestId: "2-2026" });
    if (!result.mapped) expect(result.problem).toMatch(/service_name/);
  });

  it("refuses a status Köln does not publish", () => {
    expect(mapKoelnRecord({ ...fixture[0]!, status: "in_progress" }, fetchedAt).mapped).toBe(false);
  });
});

describe("parseAddress", () => {
  it.each([
    ["50858 Köln - Junkersdorf, Am Römerhof 12a", "Junkersdorf"],
    ["50999 Köln, Weidengasse (Rodenkirchen) 10", "Rodenkirchen"],
    ["51105 Köln, Lüderichstr. 9", null],
  ])("finds the district in %s", (addressString, district) => {
    expect(parseAddress(addressString)).toEqual({ address: addressString, district });
  });

  it.each(["Köln,", "", null])("treats %j as no address", (addressString) => {
    expect(parseAddress(addressString)).toEqual({ address: null, district: null });
  });
});
