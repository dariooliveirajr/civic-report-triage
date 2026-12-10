import { describe, expect, it } from "vitest";
import { embeddingDimension } from "../../src/shared/embedding-client.js";
import { createVoyageEmbeddingClient } from "../../src/shared/voyage-embedding-client.js";

function fakeVoyage() {
  const requestBodies: { input: string[]; input_type: string }[] = [];
  const fakeFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    requestBodies.push(body);
    // Returned out of order on purpose: the client must sort by index.
    const data = body.input
      .map((_text: string, index: number) => ({
        index,
        embedding: new Array(embeddingDimension).fill(index),
      }))
      .reverse();
    return Response.json({ data });
  };
  return { fakeFetch, requestBodies };
}

describe("Voyage embedding client", () => {
  it("batches documents and keeps their order", async () => {
    const voyage = fakeVoyage();
    const client = createVoyageEmbeddingClient({
      apiKey: "test",
      model: "voyage-3.5",
      batchSize: 2,
      fetch: voyage.fakeFetch,
    });

    const vectors = await client.embedDocuments(["a", "b", "c"]);

    expect(voyage.requestBodies.map(({ input }) => input)).toEqual([["a", "b"], ["c"]]);
    expect(vectors.map((vector) => vector[0])).toEqual([0, 1, 0]);
  });

  it("uses input type document for chunks and query for report text", async () => {
    const voyage = fakeVoyage();
    const client = createVoyageEmbeddingClient({
      apiKey: "test",
      model: "voyage-3.5",
      fetch: voyage.fakeFetch,
    });

    await client.embedDocuments(["chunk"]);
    await client.embedQuery("report");

    expect(voyage.requestBodies.map(({ input_type }) => input_type)).toEqual(["document", "query"]);
  });

  it("throws with the status when Voyage refuses", async () => {
    const client = createVoyageEmbeddingClient({
      apiKey: "wrong",
      model: "voyage-3.5",
      fetch: async () => new Response("Unauthorized", { status: 401 }),
    });

    await expect(client.embedQuery("report")).rejects.toThrow(/401/);
  });
});
