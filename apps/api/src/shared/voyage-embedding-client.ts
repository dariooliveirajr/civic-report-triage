import * as zod from "zod";
import { embeddingDimension, type EmbeddingClient } from "./embedding-client.js";

export type VoyageEmbeddingClientOptions = {
  apiKey: string;
  /** EMBEDDING_MODEL; default voyage-4 (multilingual, 1024 dimensions, free allowance). */
  model: string;
  /** Texts per request; Voyage accepts up to 1000, fewer keeps requests small. */
  batchSize?: number;
  fetch?: typeof fetch;
};

const voyageResponseSchema = zod.object({
  data: zod.array(zod.object({ index: zod.number(), embedding: zod.array(zod.number()) })),
});

/** Voyage AI embeddings over its REST API (one POST per batch). */
export function createVoyageEmbeddingClient({
  apiKey,
  model,
  batchSize = 64,
  fetch: fetchFunction = globalThis.fetch,
}: VoyageEmbeddingClientOptions): EmbeddingClient {
  async function embed(texts: string[], inputType: "document" | "query"): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += batchSize) {
      const batch = texts.slice(start, start + batchSize);
      const response = await fetchFunction("https://api.voyageai.com/v1/embeddings", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          input: batch,
          input_type: inputType,
          output_dimension: embeddingDimension,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) {
        throw new Error(`Voyage embeddings answered ${response.status}: ${await response.text()}`);
      }
      const { data } = voyageResponseSchema.parse(await response.json());
      for (const item of [...data].sort((first, second) => first.index - second.index)) {
        if (item.embedding.length !== embeddingDimension) {
          throw new Error(
            `Expected ${embeddingDimension} dimensions, got ${item.embedding.length}`,
          );
        }
        vectors.push(item.embedding);
      }
    }
    return vectors;
  }

  return {
    embedDocuments: (texts) => embed(texts, "document"),
    embedQuery: async (text) => (await embed([text], "query"))[0]!,
  };
}
