import type pg from "pg";
import type { EmbeddingClient } from "../shared/embedding-client.js";
import { replacePageChunks, type ServicePageChunk } from "./repository.js";
import { reportQueryText, retrieve } from "./retrieve.js";

/** One labelled report: a real Köln report and the pages a clerk would cite for it. */
export type RetrievalCase = {
  serviceRequestId: string;
  serviceName: string;
  description: string;
  expectedUrls: string[];
};

/**
 * Embeddings recorded once with the real model, so the evaluation runs
 * offline and in CI: every indexed chunk and one query vector per case.
 */
export type RecordedEmbeddings = {
  model: string;
  recordedAt: string;
  chunks: Omit<ServicePageChunk, "fetchedAt">[];
  queries: Record<string, number[]>;
};

export type CaseResult = { serviceRequestId: string; retrievedUrls: string[]; rank: number | null };
export type RetrievalScores = { hitAt3: number; meanReciprocalRank: number; cases: CaseResult[] };

/** 1-based rank of the first retrieved URL that was expected, or null. */
export function firstRelevantRank(retrievedUrls: string[], expectedUrls: string[]): number | null {
  const index = retrievedUrls.findIndex((url) => expectedUrls.includes(url));
  return index === -1 ? null : index + 1;
}

/** hit@3: share of cases with an expected page in the top 3. MRR: mean of 1/rank (0 if missing). */
export function scoreRanks(cases: CaseResult[]): RetrievalScores {
  const count = cases.length || 1;
  return {
    hitAt3: cases.filter(({ rank }) => rank !== null && rank <= 3).length / count,
    meanReciprocalRank: cases.reduce((sum, { rank }) => sum + (rank ? 1 / rank : 0), 0) / count,
    cases,
  };
}

/** An embedding client that answers queries from recorded vectors; it never calls the API. */
export function recordedQueryClient(vectorsByQueryText: Map<string, number[]>): EmbeddingClient {
  return {
    embedDocuments: async () => {
      throw new Error("The recording holds query embeddings only");
    },
    embedQuery: async (text) => {
      const vector = vectorsByQueryText.get(text);
      if (!vector) throw new Error(`No recorded embedding for query: ${text.slice(0, 60)}`);
      return vector;
    },
  };
}

/**
 * Loads the recorded chunks into the given (test) database and runs the
 * real retrieve() for every case, ranked by page: a page counts once, at
 * the rank of its best chunk.
 */
export async function runRetrievalEval(
  databasePool: pg.Pool,
  cases: RetrievalCase[],
  recording: RecordedEmbeddings,
): Promise<RetrievalScores> {
  await databasePool.query("TRUNCATE service_page_chunks");
  const chunksByUrl = new Map<string, RecordedEmbeddings["chunks"]>();
  for (const chunk of recording.chunks) {
    chunksByUrl.set(chunk.url, [...(chunksByUrl.get(chunk.url) ?? []), chunk]);
  }
  for (const [url, chunks] of chunksByUrl) {
    await replacePageChunks(
      databasePool,
      url,
      chunks.map((chunk) => ({ ...chunk, fetchedAt: new Date(recording.recordedAt) })),
    );
  }

  const vectorsByQueryText = new Map<string, number[]>();
  for (const retrievalCase of cases) {
    const vector = recording.queries[retrievalCase.serviceRequestId];
    if (!vector) throw new Error(`No recorded query for ${retrievalCase.serviceRequestId}`);
    vectorsByQueryText.set(reportQueryText(retrievalCase), vector);
  }
  const embeddingClient = recordedQueryClient(vectorsByQueryText);

  const results: CaseResult[] = [];
  for (const retrievalCase of cases) {
    const chunks = await retrieve(retrievalCase, 10, {
      databasePool,
      embeddingClient,
    });
    const retrievedUrls = [...new Set(chunks.map(({ url }) => url))];
    results.push({
      serviceRequestId: retrievalCase.serviceRequestId,
      retrievedUrls,
      rank: firstRelevantRank(retrievedUrls, retrievalCase.expectedUrls),
    });
  }
  return scoreRanks(results);
}
