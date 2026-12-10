import { describe, expect, it } from "vitest";
import { halveWindow, splitIntoWindows } from "../../../src/reports/open311/windows.js";

const day = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

describe("splitIntoWindows", () => {
  it("splits a range into consecutive windows of at most n days", () => {
    const windows = splitIntoWindows({ start: day("2026-11-01"), end: day("2026-11-17") }, 7);

    expect(windows.map(({ start, end }) => [start.toISOString(), end.toISOString()])).toEqual([
      ["2026-11-01T00:00:00.000Z", "2026-11-08T00:00:00.000Z"],
      ["2026-11-08T00:00:00.000Z", "2026-11-15T00:00:00.000Z"],
      ["2026-11-15T00:00:00.000Z", "2026-11-17T00:00:00.000Z"],
    ]);
  });

  it("returns one window when the range is shorter than n days", () => {
    expect(splitIntoWindows({ start: day("2026-11-01"), end: day("2026-11-02") }, 1)).toHaveLength(
      1,
    );
  });

  it("refuses windows longer than 7 days", () => {
    expect(() =>
      splitIntoWindows({ start: day("2026-11-01"), end: day("2026-11-30") }, 8),
    ).toThrow();
  });

  it("refuses an empty or reversed range", () => {
    expect(() =>
      splitIntoWindows({ start: day("2026-11-02"), end: day("2026-11-01") }, 1),
    ).toThrow();
  });
});

describe("halveWindow", () => {
  it("splits at the middle", () => {
    const [first, second] = halveWindow({ start: day("2026-11-01"), end: day("2026-11-02") });

    expect(first.end.toISOString()).toBe("2026-11-01T12:00:00.000Z");
    expect(second.start).toEqual(first.end);
  });
});
