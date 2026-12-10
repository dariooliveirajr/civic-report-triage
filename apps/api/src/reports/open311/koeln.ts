import * as zod from "zod";
import type { MappingResult } from "../report.js";
import { createOpen311Client, type Open311ClientOptions } from "./client.js";
import type { Open311Client, Open311Record } from "./types.js";

export const koelnSource = {
  baseUrl: "https://sags-uns.stadt-koeln.de/georeport/v2",
  source: "sags-uns.stadt-koeln.de",
  licence: "Datenlizenz Deutschland – Zero – Version 2.0 (dl-de/zero-2-0)",
  pageCap: 100,
} as const;

/** The Köln client: the Open311 client with Köln's address and page cap. */
export function createKoelnClient(
  options: Omit<Open311ClientOptions, "baseUrl" | "pageCap"> = {},
): Open311Client {
  return createOpen311Client({
    baseUrl: koelnSource.baseUrl,
    pageCap: koelnSource.pageCap,
    ...options,
  });
}

/** Köln sends "" for missing values; they become null. */
const optionalText = zod
  .string()
  .nullish()
  .transform((value) => (value?.trim() ? value.trim() : null));

const optionalNumber = zod
  .union([zod.number(), zod.string()])
  .nullish()
  .transform((value) => {
    const number = value === null || value === undefined || value === "" ? NaN : Number(value);
    return Number.isFinite(number) ? number : null;
  });

const optionalDate = zod.iso
  .datetime({ offset: true })
  .nullish()
  .or(zod.literal(""))
  .transform((value) => (value ? new Date(value) : null));

const koelnRecordSchema = zod.object({
  service_request_id: zod.string().min(1),
  service_code: zod.string().min(1),
  service_name: zod.string().min(1),
  description: optionalText,
  address_string: optionalText,
  lat: optionalNumber,
  long: optionalNumber,
  status: zod.enum(["open", "closed"]),
  requested_datetime: zod.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  updated_datetime: optionalDate,
  media_url: optionalText,
});

/** Maps one Sag's-uns record to a Report, or says why it cannot. */
export function mapKoelnRecord(record: Open311Record, fetchedAt: Date): MappingResult {
  const parsed = koelnRecordSchema.safeParse(record);
  if (!parsed.success) {
    const id = record.service_request_id;
    return {
      mapped: false,
      serviceRequestId: typeof id === "string" ? id : null,
      problem: zod.prettifyError(parsed.error),
    };
  }

  const fields = parsed.data;
  const { address, district } = parseAddress(fields.address_string);
  return {
    mapped: true,
    report: {
      serviceRequestId: fields.service_request_id,
      serviceCode: fields.service_code,
      serviceName: fields.service_name,
      description: fields.description,
      address,
      district,
      lat: fields.lat,
      lon: fields.long,
      status: fields.status,
      requestedAt: fields.requested_datetime,
      updatedAt: fields.updated_datetime,
      mediaUrl: fields.media_url,
      raw: record,
      source: koelnSource.source,
      licence: koelnSource.licence,
      fetchedAt,
    },
  };
}

/**
 * Köln has no district field. Seen forms of address_string:
 *   "50858 Köln - Junkersdorf, Am Römerhof 12a"  district after "Köln - "
 *   "50999 Köln, Weidengasse (Rodenkirchen) 10"  district in brackets
 *   "51105 Köln, Lüderichstr. 9"                  no district
 *   "Köln,"                                       no address at all
 */
export function parseAddress(addressString: string | null): {
  address: string | null;
  district: string | null;
} {
  if (!addressString || !/[^\s,]/.test(addressString.replace(/^Köln/, ""))) {
    return { address: null, district: null };
  }
  const districtAfterDash = addressString.match(/Köln - ([^,]+),/)?.[1];
  const districtInBrackets = addressString.match(/\(([^)]+)\)/)?.[1];
  return {
    address: addressString,
    district: (districtAfterDash ?? districtInBrackets)?.trim() ?? null,
  };
}
