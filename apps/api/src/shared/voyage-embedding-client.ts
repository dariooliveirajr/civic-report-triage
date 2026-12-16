import * as zod from "zod";
import { embeddingDimension, type EmbeddingClient } from "./embedding-client.js";

export type VoyageEmbeddingClientOptions = {
  apiKey: string;
  /** EMBEDDING_MODEL; default voyage-4 (multilingual, 1024 dimensions, free allowance). */
  model: string;
  /**
   * Texts per request. 8 chunks of about 2,400 characters stay well under the
   * 10,000 tokens a minute that a free account without a payment method gets.
   */
  batchSize?: number;
  fetch?: typeof fetch;
  /** For tests: no real waiting before a retry. */
  sleep?: (milliseconds: number) => Promise<void>;
};

/**
 * A free Voyage account without a payment method may send 3 requests a minute.
 * On HTTP 429 the client waits (Retry-After, else 21 s) and tries again: up to
 * 6 times while indexing, once for the query of a draft, so a clerk never waits
 * much longer than one window.
 */
const rateLimitRetries = { document: 6, query: 1 } as const;
const defaultRateLimitWaitMilliseconds = 21_000;

function waitMilliseconds(response: Response): number {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0
    ? seconds * 1_000
    : defaultRateLimitWaitMilliseconds;
}

const voyageResponseSchema = zod.object({
  data: zod.array(zod.object({ index: zod.number(), embedding: zod.array(zod.number()) })),
});

/** Voyage AI embeddings over its REST API (one POST per batch). */
export function createVoyageEmbeddingClient({
  apiKey,
  model,
  batchSize = 8,
  fetch: fetchFunction = globalThis.fetch,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}: VoyageEmbeddingClientOptions): EmbeddingClient {
  async function post(body: object, retries: number): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetchFunction("https://api.voyageai.com/v1/embeddings", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      if (response.status !== 429 || attempt >= retries) return response;
      await sleep(waitMilliseconds(response));
    }
  }

  async function embed(texts: string[], inputType: "document" | "query"): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += batchSize) {
      const batch = texts.slice(start, start + batchSize);
      const response = await post(
        { model, input: batch, input_type: inputType, output_dimension: embeddingDimension },
        rateLimitRetries[inputType],
      );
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
