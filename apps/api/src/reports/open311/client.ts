import type { Open311Client, Open311Record, ResponseListener, TimeWindow } from "./types.js";
import { halveWindow, splitIntoWindows, windowLengthMilliseconds } from "./windows.js";

export type Open311ClientOptions = {
  /** e.g. https://sags-uns.stadt-koeln.de/georeport/v2 */
  baseUrl: string;
  /** Records per response the server returns at most (Köln: 100). */
  pageCap: number;
  /** Length of the first windows; a full window is halved until it fits. */
  windowDays?: number;
  /** Shortest window; below it the client pages instead of halving. */
  minimumWindowMilliseconds?: number;
  /** Hard stop for paging, in case a server repeats the last page forever. */
  maximumPages?: number;
  timeoutMilliseconds?: number;
  /** Retries after the first attempt, on timeouts, network errors, 5xx and proxy errors. */
  retries?: number;
  /** Backoff before retry n is baseDelay * 2^(n-1). */
  baseDelayMilliseconds?: number;
  /** Pause between two requests, to be polite to the city's server. */
  pauseMilliseconds?: number;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  onResponse?: ResponseListener;
};

export class Open311RequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "Open311RequestError";
  }
}

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * HTTP client for an Open311 GeoReport v2 API.
 *
 * Every query sends start_date and end_date. Windows that come back full
 * (as many records as the page cap) are halved and asked again, because
 * Köln's paging was seen to skip records (ADR 0006). Paging is the fallback
 * for windows that cannot be halved any further.
 */
export function createOpen311Client(options: Open311ClientOptions): Open311Client {
  const settings = {
    windowDays: 1,
    minimumWindowMilliseconds: 60 * 60 * 1000,
    maximumPages: 50,
    timeoutMilliseconds: 30_000,
    retries: 4,
    baseDelayMilliseconds: 2_000,
    pauseMilliseconds: 500,
    fetch: globalThis.fetch,
    sleep: defaultSleep,
    ...options,
  };

  async function requestPage(window: TimeWindow, page: number): Promise<Open311Record[]> {
    const url = new URL(`${settings.baseUrl.replace(/\/$/, "")}/requests.json`);
    url.searchParams.set("start_date", window.start.toISOString());
    url.searchParams.set("end_date", window.end.toISOString());
    if (page > 1) url.searchParams.set("page", String(page));

    for (let attempt = 0; ; attempt += 1) {
      try {
        await settings.sleep(attempt === 0 ? settings.pauseMilliseconds : backoff(attempt));
        const body = await getBody(url);
        await settings.onResponse?.({ window, page, body });
        return parseRecords(body);
      } catch (error) {
        const retryable = error instanceof Open311RequestError ? error.retryable : true;
        if (!retryable || attempt >= settings.retries) throw error;
      }
    }
  }

  function backoff(attempt: number): number {
    return settings.baseDelayMilliseconds * 2 ** (attempt - 1);
  }

  async function getBody(url: URL): Promise<string> {
    let response: Response;
    try {
      response = await settings.fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(settings.timeoutMilliseconds),
      });
    } catch (error) {
      // Timeout (AbortSignal) or network error: worth another try.
      throw new Open311RequestError(`Request to ${url} failed: ${String(error)}`, true);
    }
    const body = await response.text();
    if (!response.ok) {
      // 5xx includes the proxy errors Köln sends (502, 504). 4xx means a wrong query.
      throw new Open311RequestError(`${url} answered ${response.status}`, response.status >= 500);
    }
    return body;
  }

  async function fetchWindow(window: TimeWindow): Promise<Open311Record[]> {
    const firstPage = await requestPage(window, 1);
    if (firstPage.length < settings.pageCap) return firstPage;

    if (windowLengthMilliseconds(window) >= 2 * settings.minimumWindowMilliseconds) {
      const [firstHalf, secondHalf] = halveWindow(window);
      return [...(await fetchWindow(firstHalf)), ...(await fetchWindow(secondHalf))];
    }

    const records = [...firstPage];
    for (let page = 2; page <= settings.maximumPages; page += 1) {
      const pageRecords = await requestPage(window, page);
      records.push(...pageRecords);
      if (pageRecords.length < settings.pageCap) break;
    }
    return records;
  }

  return {
    async fetchServiceRequests(range) {
      const recordsById = new Map<string, Open311Record>();
      for (const window of splitIntoWindows(range, settings.windowDays)) {
        for (const record of await fetchWindow(window)) {
          // Windows touch at their edges; a record on an edge can come back twice.
          recordsById.set(String(record.service_request_id), record);
        }
      }
      return [...recordsById.values()];
    },
  };
}

function parseRecords(body: string): Open311Record[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    // An HTML error page from a proxy in front of the API, with status 200.
    throw new Open311RequestError("Response is not JSON", true);
  }
  const records = Array.isArray(parsed)
    ? parsed
    : (parsed as { service_requests?: unknown })?.service_requests;
  if (!Array.isArray(records)) {
    throw new Open311RequestError("Response is not a list of service requests", false);
  }
  return records.filter(
    (record): record is Open311Record => typeof record === "object" && record !== null,
  );
}
