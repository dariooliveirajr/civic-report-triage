// Integration test against the Compose database (npm run test:integration).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { replacePageChunks, type ServicePageChunk } from "../../src/service-pages/repository.js";
import { reportQueryText, retrieve } from "../../src/service-pages/retrieve.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";
import { createFakeEmbeddingClient, fakeEmbed } from "../fakes.js";

const config = loadConfig({
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});

/** Seeds one chunk per page, embedded with the fake embedder. */
function chunk(url: string, categories: string[], text: string): ServicePageChunk {
  return {
    url,
    chunkIndex: 0,
    title: url,
    categories,
    text,
    embedding: fakeEmbed(text),
    source: "www.stadt-koeln.de",
    licence: "© Stadt Köln",
    fetchedAt: new Date("2026-12-10T12:00:00Z"),
  };
}

const pages = [
  chunk("https://example.test/gully", ["Gully verstopft"], "Gully verstopft Wasser läuft nicht ab StEB reinigt"),
  chunk("https://example.test/muell", ["Wilder Müll"], "Wilder Müll Sperrmüll am Straßenrand AWB holt ab"),
  chunk("https://example.test/laterne", ["Leuchtmittel defekt"], "Laterne dunkel Leuchtmittel defekt RheinNetz"),
];

describe("retrieve", () => {
  const databasePool = createDatabasePool(config);
  const embeddingClient = createFakeEmbeddingClient();

  beforeAll(async () => {
    await databasePool.query("TRUNCATE service_page_chunks");
    for (const page of pages) await replacePageChunks(databasePool, page.url, [page]);
  });
  afterAll(() => databasePool.end());

  it("returns the chunks of the report's category first, with scores", async () => {
    const chunks = await retrieve(
      { serviceName: "Wilder Müll", description: "Sperrmüll am Straßenrand" },
      3,
      { databasePool, embeddingClient },
    );

    expect(chunks.map(({ url, matchedCategory }) => [url, matchedCategory])).toEqual([
      ["https://example.test/muell", true],
      expect.arrayContaining([expect.any(String), false]),
      expect.arrayContaining([expect.any(String), false]),
    ]);
    expect(chunks[0]!.score).toBeGreaterThan(chunks[1]!.score);
  });

  it("matches the category without regard to case", async () => {
    const [first] = await retrieve({ serviceName: "wilder müll", description: null }, 1, {
      databasePool,
      embeddingClient,
    });

    expect(first?.url).toBe("https://example.test/muell");
  });

  it("falls back to the closest chunks of all pages for an unlisted category", async () => {
    const chunks = await retrieve(
      { serviceName: "Brunnen", description: "Wasser läuft nicht ab, Gully verstopft" },
      1,
      { databasePool, embeddingClient },
    );

    expect(chunks).toMatchObject([{ url: "https://example.test/gully", matchedCategory: false }]);
  });

  it("uses the HNSW index from the migration", async () => {
    const index = await databasePool.query(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'service_page_chunks_embedding_hnsw'",
    );

    expect(index.rows[0]?.indexdef).toMatch(/hnsw \(embedding vector_cosine_ops\)/);
  });
});

describe("reportQueryText", () => {
  it("joins category and description, and skips a missing description", () => {
    expect(reportQueryText({ serviceName: "Graffiti", description: "Schule besprüht" })).toBe(
      "Graffiti: Schule besprüht",
    );
    expect(reportQueryText({ serviceName: "Graffiti", description: null })).toBe("Graffiti");
  });
});
