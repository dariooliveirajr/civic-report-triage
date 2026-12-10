import type pg from "pg";
import type { EmbeddingClient } from "../shared/embedding-client.js";
import { chunkParagraphs } from "./chunk.js";
import { extractMainText } from "./extract.js";
import type { PageFetcher } from "./fetch-page.js";
import { deleteChunksOfUnlistedPages, replacePageChunks } from "./repository.js";
import type { ServicePageSource } from "./sources.js";

export type PageIndexingResult =
  | { url: string; status: "indexed"; chunks: number }
  | { url: string; status: "failed"; error: string };

export type IndexingDependencies = {
  databasePool: pg.Pool;
  embeddingClient: EmbeddingClient;
  fetchPage: PageFetcher;
};

/**
 * Indexes every listed page: fetch, extract, chunk, embed, store. A page
 * that fails keeps the chunks stored from its last good fetch; the other
 * pages go on. Pages removed from sources.yaml lose their chunks.
 */
export async function indexServicePages(
  sources: ServicePageSource[],
  { databasePool, embeddingClient, fetchPage }: IndexingDependencies,
): Promise<{ pages: PageIndexingResult[]; chunksOfUnlistedPagesDeleted: number }> {
  const pages: PageIndexingResult[] = [];

  for (const source of sources) {
    try {
      const { html, fetchedAt } = await fetchPage(source.url);
      const { title, paragraphs } = extractMainText(html);
      const texts = chunkParagraphs(paragraphs);
      if (texts.length === 0) throw new Error("No main text found on the page");

      // The title goes into the embedded text too: it often names the topic the paragraphs leave out.
      const embeddings = await embeddingClient.embedDocuments(
        texts.map((text) => `${title}\n\n${text}`),
      );
      await replacePageChunks(
        databasePool,
        source.url,
        texts.map((text, chunkIndex) => ({
          url: source.url,
          chunkIndex,
          title,
          categories: source.categories,
          text,
          embedding: embeddings[chunkIndex]!,
          source: new URL(source.url).hostname,
          licence: source.licence,
          fetchedAt,
        })),
      );
      pages.push({ url: source.url, status: "indexed", chunks: texts.length });
    } catch (error) {
      pages.push({
        url: source.url,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const chunksOfUnlistedPagesDeleted = await deleteChunksOfUnlistedPages(
    databasePool,
    sources.map(({ url }) => url),
  );
  return { pages, chunksOfUnlistedPagesDeleted };
}
