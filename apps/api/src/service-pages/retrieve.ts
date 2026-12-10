import type pg from "pg";
import type { Report } from "../reports/report.js";
import type { EmbeddingClient } from "../shared/embedding-client.js";
import { toVectorLiteral } from "./repository.js";

export type RetrievedChunk = {
  id: string;
  url: string;
  chunkIndex: number;
  title: string;
  text: string;
  fetchedAt: Date;
  /** Cosine similarity, 1 = same direction, 0 = unrelated. */
  score: number;
  /** True when the chunk's page is listed for the report's category. */
  matchedCategory: boolean;
};

export type RetrievalDependencies = { databasePool: pg.Pool; embeddingClient: EmbeddingClient };

/** The text that stands for a report in the search: its category and the citizen's words. */
export function reportQueryText(report: Pick<Report, "serviceName" | "description">): string {
  return [report.serviceName, report.description].filter(Boolean).join(": ");
}

/**
 * The k chunks closest to the report. Chunks of pages listed for the
 * report's category come first; when there are fewer than k of them, the
 * closest chunks of other pages fill up the list (fallback to all of Köln).
 */
export async function retrieve(
  report: Pick<Report, "serviceName" | "description">,
  k: number,
  { databasePool, embeddingClient }: RetrievalDependencies,
): Promise<RetrievedChunk[]> {
  const queryVector = toVectorLiteral(await embeddingClient.embedQuery(reportQueryText(report)));

  const client = await databasePool.connect();
  try {
    await client.query("BEGIN");
    // pgvector 0.8: keep scanning the HNSW index until enough rows pass the filter.
    await client.query("SET LOCAL hnsw.iterative_scan = relaxed_order");

    const inCategory = await searchChunks(client, queryVector, k, report.serviceName, "inside");
    const rest =
      inCategory.length < k
        ? await searchChunks(client, queryVector, k - inCategory.length, report.serviceName, "outside")
        : [];
    await client.query("COMMIT");
    return [...inCategory, ...rest];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function searchChunks(
  client: pg.PoolClient,
  queryVector: string,
  limit: number,
  category: string,
  side: "inside" | "outside",
): Promise<RetrievedChunk[]> {
  const categoryCondition =
    side === "inside"
      ? "lower($3) = ANY(SELECT lower(category) FROM unnest(categories) AS category)"
      : "NOT (lower($3) = ANY(SELECT lower(category) FROM unnest(categories) AS category))";
  const result = await client.query<{
    id: string;
    url: string;
    chunk_index: number;
    title: string;
    text: string;
    fetched_at: Date;
    score: number;
  }>(
    `SELECT id, url, chunk_index, title, text, fetched_at,
            1 - (embedding <=> $1::vector) AS score
       FROM service_page_chunks
      WHERE ${categoryCondition}
      ORDER BY embedding <=> $1::vector
      LIMIT $2`,
    [queryVector, limit, category],
  );
  return result.rows.map((row) => ({
    id: row.id,
    url: row.url,
    chunkIndex: row.chunk_index,
    title: row.title,
    text: row.text,
    fetchedAt: row.fetched_at,
    score: Number(row.score),
    matchedCategory: side === "inside",
  }));
}
