import { describe, expect, it } from "vitest";
import { applyRules } from "../../src/triage/rules.js";

describe("applyRules (v0.1 pass-through)", () => {
  it("returns the same report with an empty classification", () => {
    const report = { serviceName: "Wilder Müll", description: "Sofa am Straßenrand" };

    const result = applyRules(report);

    expect(result.report).toBe(report);
    expect(result.classification).toEqual({});
  });
});
