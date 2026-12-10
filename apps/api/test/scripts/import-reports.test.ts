import { describe, expect, it } from "vitest";
import { parseRange } from "../../src/scripts/import-reports.js";

describe("import-reports arguments", () => {
  it("includes both days", () => {
    expect(parseRange(["--from", "2026-11-01", "--to", "2026-11-30"])).toEqual({
      start: new Date("2026-11-01T00:00:00Z"),
      end: new Date("2026-12-01T00:00:00Z"),
    });
  });

  it.each([
    [[]],
    [["--from", "2026-11-01"]],
    [["--from", "1.11.2026", "--to", "2026-11-30"]],
    [["--from", "2026-11-30", "--to", "2026-11-01"]],
  ])("refuses %j", (argumentList) => {
    expect(() => parseRange(argumentList)).toThrow();
  });
});
