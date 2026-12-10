// Retrieval evaluation on 21 labelled real Köln reports (docs/EVAL.md).
//
//   npm run eval:retrieval -- --record   Embeds the cases with Voyage and saves them,
//                                        with the indexed chunks of the development
//                                        database, to test/retrieval/embeddings.json.
//                                        Needs EMBEDDING_API_KEY and indexed pages.
//   npm run eval:retrieval               Prints hit@3 and MRR from the saved
//                                        embeddings, against the test database.
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  runRetrievalEval,
  type RecordedEmbeddings,
  type RetrievalCase,
} from "../service-pages/retrieval-eval.js";
import { reportQueryText } from "../service-pages/retrieve.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";
import { createModelClients } from "../shared/model-clients.js";

const casesFile = new URL("../../test/retrieval/cases.json", import.meta.url);
const embeddingsFile = new URL("../../test/retrieval/embeddings.json", import.meta.url);
const { values } = parseArgs({ options: { record: { type: "boolean", default: false } } });

const config = loadConfig();
const cases: RetrievalCase[] = JSON.parse(await readFile(casesFile, "utf8"));

if (values.record) {
  const { embeddingClient } = createModelClients(config);
  if (!embeddingClient) {
    console.error("Set EMBEDDING_API_KEY in .env first (Voyage AI).");
    process.exit(1);
  }
  const databasePool = createDatabasePool(config);
  try {
    const chunks = await databasePool.query<{
      url: string;
      chunkIndex: number;
      title: string;
      categories: string[];
      text: string;
      embedding: string;
      source: string;
      licence: string;
    }>(
      `SELECT url, chunk_index AS "chunkIndex", title, categories, text, embedding::text AS embedding,
              source, licence
         FROM service_page_chunks ORDER BY url, chunk_index`,
    );
    if (chunks.rows.length === 0)
      throw new Error("No chunks: run npm run index-service-pages first");

    const queries: Record<string, number[]> = {};
    for (const retrievalCase of cases) {
      queries[retrievalCase.serviceRequestId] = (
        await embeddingClient.embedQuery(reportQueryText(retrievalCase))
      ).map(roundVector);
    }
    const recording: RecordedEmbeddings = {
      model: config.EMBEDDING_MODEL,
      recordedAt: new Date().toISOString(),
      chunks: chunks.rows.map((chunk) => ({
        ...chunk,
        embedding: (JSON.parse(chunk.embedding) as number[]).map(roundVector),
      })),
      queries,
    };
    await writeFile(embeddingsFile, `${JSON.stringify(recording)}\n`);
    console.log(`Recorded ${chunks.rows.length} chunks and ${cases.length} queries.`);
  } finally {
    await databasePool.end();
  }
}

const recording: RecordedEmbeddings = JSON.parse(await readFile(embeddingsFile, "utf8"));
const testDatabasePool = createDatabasePool({
  ...config,
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage_test",
});
try {
  const scores = await runRetrievalEval(testDatabasePool, cases, recording);
  for (const result of scores.cases) {
    console.log(
      `${result.rank === null ? "miss" : `#${result.rank}  `}  ${result.serviceRequestId}`,
    );
  }
  console.log(`hit@3 ${scores.hitAt3.toFixed(2)}   MRR ${scores.meanReciprocalRank.toFixed(2)}`);
} finally {
  await testDatabasePool.end();
}

/** Six decimals keep the file small; cosine scores change in the sixth place at most. */
function roundVector(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
