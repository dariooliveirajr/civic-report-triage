import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  firstRelevantRank,
  scoreRanks,
  type RetrievalCase,
} from "../../src/service-pages/retrieval-eval.js";
import { loadServicePageSources } from "../../src/service-pages/sources.js";

describe("retrieval metrics", () => {
  it("finds the rank of the first expected page", () => {
    expect(firstRelevantRank(["a", "b", "c"], ["c", "b"])).toBe(2);
    expect(firstRelevantRank(["a"], ["z"])).toBeNull();
  });

  it("computes hit@3 and MRR", () => {
    const scores = scoreRanks([
      { serviceRequestId: "1", retrievedUrls: [], rank: 1 },
      { serviceRequestId: "2", retrievedUrls: [], rank: 2 },
      { serviceRequestId: "3", retrievedUrls: [], rank: 4 },
      { serviceRequestId: "4", retrievedUrls: [], rank: null },
    ]);

    expect(scores.hitAt3).toBe(0.5);
    expect(scores.meanReciprocalRank).toBeCloseTo((1 + 0.5 + 0.25 + 0) / 4);
  });
});

describe("retrieval cases", () => {
  const cases: RetrievalCase[] = JSON.parse(
    readFileSync(new URL("./cases.json", import.meta.url), "utf8"),
  );

  it("has about 20 labelled real reports", () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
    expect(
      cases.every(({ description, expectedUrls }) => description && expectedUrls.length > 0),
    ).toBe(true);
  });

  it("expects only pages that are listed in sources.yaml", async () => {
    const sources = await loadServicePageSources(
      new URL("../../../../service-pages/sources.yaml", import.meta.url).pathname,
    );
    const listedUrls = new Set(sources.map(({ url }) => url));

    expect(
      cases.flatMap(({ expectedUrls }) => expectedUrls).filter((url) => !listedUrls.has(url)),
    ).toEqual([]);
  });
});
