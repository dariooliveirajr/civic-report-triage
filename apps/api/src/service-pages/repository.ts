import type pg from "pg";

export type ServicePageChunk = {
  url: string;
  chunkIndex: number;
  title: string;
  categories: string[];
  text: string;
  embedding: number[];
  source: string;
  licence: string;
  fetchedAt: Date;
};

/** pgvector's text form: [0.1,0.2,...] */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

/**
 * Replaces all chunks of one page in one transaction: upserts the new
 * chunks and deletes chunks left over from a longer earlier version.
 */
export async function replacePageChunks(
  databasePool: pg.Pool,
  url: string,
  chunks: ServicePageChunk[],
): Promise<void> {
  const client = await databasePool.connect();
  try {
    await client.query("BEGIN");
    for (const chunk of chunks) {
      await client.query(
        `INSERT INTO service_page_chunks
           (url, chunk_index, title, categories, text, embedding, source, licence, fetched_at)
         VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, $9)
         ON CONFLICT (url, chunk_index) DO UPDATE SET
           title = EXCLUDED.title,
           categories = EXCLUDED.categories,
           text = EXCLUDED.text,
           embedding = EXCLUDED.embedding,
           source = EXCLUDED.source,
           licence = EXCLUDED.licence,
           fetched_at = EXCLUDED.fetched_at`,
        [
          chunk.url,
          chunk.chunkIndex,
          chunk.title,
          chunk.categories,
          chunk.text,
          toVectorLiteral(chunk.embedding),
          chunk.source,
          chunk.licence,
          chunk.fetchedAt,
        ],
      );
    }
    await client.query("DELETE FROM service_page_chunks WHERE url = $1 AND chunk_index >= $2", [
      url,
      chunks.length,
    ]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Removes chunks of pages that are no longer listed in sources.yaml. */
export async function deleteChunksOfUnlistedPages(
  databasePool: pg.Pool,
  listedUrls: string[],
): Promise<number> {
  const result = await databasePool.query(
    "DELETE FROM service_page_chunks WHERE NOT (url = ANY($1::text[]))",
    [listedUrls],
  );
  return result.rowCount ?? 0;
}
