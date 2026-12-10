// Integration test against the Compose database (npm run test:integration).
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { indexServicePages } from "../../src/service-pages/indexing.js";
import type { PageFetcher } from "../../src/service-pages/fetch-page.js";
import type { ServicePageSource } from "../../src/service-pages/sources.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";
import { createFakeEmbeddingClient } from "../fakes.js";

const config = loadConfig({
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});
const html = readFileSync(
  new URL("../fixtures/service-pages/koeln-page.html", import.meta.url),
  "utf8",
);
const wilderMuell: ServicePageSource = {
  url: "https://www.stadt-koeln.de/wilder-muell.html",
  categories: ["Wilder Müll"],
  department: "AWB",
  licence: "© Stadt Köln",
};
const fetchedAt = new Date("2026-12-10T12:00:00Z");
const workingFetcher: PageFetcher = async () => ({ html, fetchedAt });
const failingFetcher: PageFetcher = async (url) => {
  throw new Error(`${url} answered 410`);
};

describe("indexServicePages", () => {
  const databasePool = createDatabasePool(config);

  beforeEach(() => databasePool.query("TRUNCATE service_page_chunks"));
  afterAll(() => databasePool.end());

  it("stores the page's chunks with categories, provenance and embedding", async () => {
    const summary = await indexServicePages([wilderMuell], {
      databasePool,
      embeddingClient: createFakeEmbeddingClient(),
      fetchPage: workingFetcher,
    });

    expect(summary.pages).toEqual([{ url: wilderMuell.url, status: "indexed", chunks: 1 }]);
    const rows = await databasePool.query(
      "SELECT url, chunk_index, title, categories, source, licence, fetched_at, vector_dims(embedding) AS dimensions FROM service_page_chunks",
    );
    expect(rows.rows).toEqual([
      {
        url: wilderMuell.url,
        chunk_index: 0,
        title: "Wilder Müll",
        categories: ["Wilder Müll"],
        source: "www.stadt-koeln.de",
        licence: "© Stadt Köln",
        fetched_at: fetchedAt,
        dimensions: 1024,
      },
    ]);
  });

  it("keeps the stored chunks of a page that cannot be fetched", async () => {
    const embeddingClient = createFakeEmbeddingClient();
    await indexServicePages([wilderMuell], {
      databasePool,
      embeddingClient,
      fetchPage: workingFetcher,
    });

    const summary = await indexServicePages([wilderMuell], {
      databasePool,
      embeddingClient,
      fetchPage: failingFetcher,
    });

    expect(summary.pages[0]).toMatchObject({ status: "failed", error: expect.stringMatching(/410/) });
    const count = await databasePool.query("SELECT count(*)::int AS chunks FROM service_page_chunks");
    expect(count.rows[0]).toEqual({ chunks: 1 });
  });

  it("deletes the chunks of a page removed from sources.yaml", async () => {
    const dependencies = {
      databasePool,
      embeddingClient: createFakeEmbeddingClient(),
      fetchPage: workingFetcher,
    };
    await indexServicePages([wilderMuell], dependencies);

    const summary = await indexServicePages([], dependencies);

    expect(summary.chunksOfUnlistedPagesDeleted).toBe(1);
  });
});
