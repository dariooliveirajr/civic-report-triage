/** Length of every vector; the service_page_chunks.embedding column has this size. */
export const embeddingDimension = 1024;

/**
 * Port to the embedding API (ADR 0003): Voyage AI in production, a fake in
 * tests. Documents (chunks) and queries (report text) are embedded with
 * different input types, which retrieval quality depends on.
 */
export interface EmbeddingClient {
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}
