// Retrieval quality gate (docs/EVAL.md). Runs the real retrieve() against
// the test database with embeddings recorded from Voyage, so CI needs no key.
import { existsSync, readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import {
  runRetrievalEval,
  type RecordedEmbeddings,
  type RetrievalCase,
} from "../../src/service-pages/retrieval-eval.js";
import { createDatabasePool } from "../../src/shared/database.js";
import { fakeEmbed } from "../fakes.js";
import { testConfig } from "../test-database.js";

/** Agreed minimum scores; CI fails below them. Baseline in docs/EVAL.md. */
const retrievalThresholds = { hitAt3: 0.8, meanReciprocalRank: 0.6 };

const embeddingsFile = new URL("./embeddings.json", import.meta.url);
const cases: RetrievalCase[] = JSON.parse(
  readFileSync(new URL("./cases.json", import.meta.url), "utf8"),
);

describe("retrieval evaluation runner", () => {
  const databasePool = createDatabasePool(testConfig);
  afterAll(() => databasePool.end());

  it("scores a recording end to end (fake embeddings, real retrieve and pgvector)", async () => {
    const pageText = "Gully verstopft Wasser läuft nicht ab StEB reinigt";
    const recording: RecordedEmbeddings = {
      model: "fake",
      recordedAt: "2026-12-10T12:00:00Z",
      chunks: [
        {
          url: "https://example.test/gully",
          chunkIndex: 0,
          title: "Gully",
          categories: ["Gully verstopft"],
          text: pageText,
          embedding: fakeEmbed(pageText),
          source: "example.test",
          licence: "test",
        },
      ],
      queries: { "1-2026": fakeEmbed("Gully verstopft: Wasser läuft nicht ab") },
    };

    const scores = await runRetrievalEval(
      databasePool,
      [
        {
          serviceRequestId: "1-2026",
          serviceName: "Gully verstopft",
          description: "Wasser läuft nicht ab",
          expectedUrls: ["https://example.test/gully"],
        },
      ],
      recording,
    );

    expect(scores).toMatchObject({ hitAt3: 1, meanReciprocalRank: 1 });
  });
});

// Until `npm run eval:retrieval -- --record` has been run with a Voyage key,
// there are no recorded embeddings and the gate is skipped (said in the output).
describe.skipIf(!existsSync(embeddingsFile))("retrieval quality on 21 real reports", () => {
  const databasePool = createDatabasePool(testConfig);
  afterAll(() => databasePool.end());

  it(`reaches hit@3 >= ${retrievalThresholds.hitAt3} and MRR >= ${retrievalThresholds.meanReciprocalRank}`, async () => {
    const recording: RecordedEmbeddings = JSON.parse(readFileSync(embeddingsFile, "utf8"));

    const scores = await runRetrievalEval(databasePool, cases, recording);

    expect(scores.hitAt3).toBeGreaterThanOrEqual(retrievalThresholds.hitAt3);
    expect(scores.meanReciprocalRank).toBeGreaterThanOrEqual(
      retrievalThresholds.meanReciprocalRank,
    );
  });
});
