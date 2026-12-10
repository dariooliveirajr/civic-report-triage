import { describe, expect, it } from "vitest";
import {
  createOpen311Client,
  type Open311ClientOptions,
} from "../../../src/reports/open311/client.js";

type RecordedRequest = { start: string; end: string; page: number };

/** A fake Open311 server: answers from a list of reports by requested_datetime. */
function fakeServer(timestamps: string[], pageCap: number) {
  const requests: RecordedRequest[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = new URL(String(input));
    const start = url.searchParams.get("start_date") ?? "";
    const end = url.searchParams.get("end_date") ?? "";
    const page = Number(url.searchParams.get("page") ?? 1);
    requests.push({ start, end, page });
    const inWindow = timestamps
      .filter((timestamp) => timestamp >= start && timestamp < end)
      .map((timestamp, index) => ({ service_request_id: `${index}-${timestamp}`, timestamp }));
    return Response.json(inWindow.slice((page - 1) * pageCap, page * pageCap));
  };
  return { fakeFetch, requests };
}

const noWait = async () => {};
const baseOptions = {
  baseUrl: "https://open311.example/georeport/v2",
  sleep: noWait,
} satisfies Partial<Open311ClientOptions>;

const range = {
  start: new Date("2026-11-01T00:00:00Z"),
  end: new Date("2026-11-03T00:00:00Z"),
};

/** count timestamps spread evenly over the given day. */
function spreadOverDay(isoDate: string, count: number): string[] {
  const dayStart = new Date(`${isoDate}T00:00:00Z`).getTime();
  return Array.from({ length: count }, (_, index) =>
    new Date(dayStart + Math.floor((index * 86_400_000) / count)).toISOString(),
  );
}

describe("Open311 HTTP client", () => {
  it("sends start_date and end_date for every day window", async () => {
    const server = fakeServer(spreadOverDay("2026-11-01", 3), 100);
    const client = createOpen311Client({ ...baseOptions, pageCap: 100, fetch: server.fakeFetch });

    const records = await client.fetchServiceRequests(range);

    expect(records).toHaveLength(3);
    expect(server.requests).toEqual([
      { start: "2026-11-01T00:00:00.000Z", end: "2026-11-02T00:00:00.000Z", page: 1 },
      { start: "2026-11-02T00:00:00.000Z", end: "2026-11-03T00:00:00.000Z", page: 1 },
    ]);
  });

  it("halves a window that comes back full instead of trusting the paging", async () => {
    const server = fakeServer(spreadOverDay("2026-11-01", 15), 10);
    const client = createOpen311Client({ ...baseOptions, pageCap: 10, fetch: server.fakeFetch });

    const records = await client.fetchServiceRequests({
      start: range.start,
      end: new Date("2026-11-02T00:00:00Z"),
    });

    expect(records).toHaveLength(15);
    expect(
      server.requests.map(({ start, end }) => [start.slice(11, 16), end.slice(11, 16)]),
    ).toEqual([
      ["00:00", "00:00"],
      ["00:00", "12:00"],
      ["12:00", "00:00"],
    ]);
  });

  it("pages through a window that is too short to halve", async () => {
    // 25 reports in the same minute: halving cannot help, so it pages.
    const sameMinute = Array.from({ length: 25 }, () => "2026-11-01T10:00:00.000Z");
    const server = fakeServer(sameMinute, 10);
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 10,
      fetch: server.fakeFetch,
      minimumWindowMilliseconds: 86_400_000,
    });

    const records = await client.fetchServiceRequests({
      start: range.start,
      end: new Date("2026-11-02T00:00:00Z"),
    });

    expect(records).toHaveLength(25);
    expect(server.requests.map(({ page }) => page)).toEqual([1, 2, 3]);
  });

  it("removes duplicates that come back from two windows", async () => {
    const fakeFetch: typeof fetch = async () => Response.json([{ service_request_id: "1-2026" }]);
    const client = createOpen311Client({ ...baseOptions, pageCap: 100, fetch: fakeFetch });

    expect(await client.fetchServiceRequests(range)).toEqual([{ service_request_id: "1-2026" }]);
  });

  it("retries with exponential backoff on timeouts, 5xx and HTML proxy pages", async () => {
    const answers = [
      () => Promise.reject(new DOMException("The operation timed out", "TimeoutError")),
      () => Promise.resolve(new Response("Bad Gateway", { status: 502 })),
      () => Promise.resolve(new Response("<html>Proxy Error</html>", { status: 200 })),
      () => Promise.resolve(Response.json([{ service_request_id: "1-2026" }])),
    ];
    const waits: number[] = [];
    let call = 0;
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 100,
      pauseMilliseconds: 0,
      baseDelayMilliseconds: 1_000,
      fetch: () => answers[call++]!(),
      sleep: async (milliseconds) => void waits.push(milliseconds),
    });

    const records = await client.fetchServiceRequests({
      start: range.start,
      end: new Date("2026-11-02T00:00:00Z"),
    });

    expect(records).toHaveLength(1);
    expect(waits).toEqual([0, 1_000, 2_000, 4_000]);
  });

  it("gives up after the configured retries", async () => {
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 100,
      retries: 2,
      fetch: async () => new Response("Gateway Timeout", { status: 504 }),
    });

    await expect(client.fetchServiceRequests(range)).rejects.toThrow(/504/);
  });

  it("does not retry a 4xx, which means a wrong query", async () => {
    let calls = 0;
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 100,
      fetch: async () => {
        calls += 1;
        return new Response("Bad Request", { status: 400 });
      },
    });

    await expect(client.fetchServiceRequests(range)).rejects.toThrow(/400/);
    expect(calls).toBe(1);
  });

  it("reads the object shape some cities use", async () => {
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 100,
      fetch: async () => Response.json({ service_requests: [{ service_request_id: 87461 }] }),
    });

    expect(await client.fetchServiceRequests(range)).toEqual([{ service_request_id: 87461 }]);
  });

  it("hands every response body to the listener", async () => {
    const bodies: string[] = [];
    const client = createOpen311Client({
      ...baseOptions,
      pageCap: 100,
      fetch: async () => Response.json([]),
      onResponse: ({ body }) => void bodies.push(body),
    });

    await client.fetchServiceRequests(range);

    expect(bodies).toEqual(["[]", "[]"]);
  });
});
