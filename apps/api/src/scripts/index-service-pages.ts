// Indexes the pages listed in service-pages/sources.yaml. Started by hand:
//   npm run index-service-pages
import path from "node:path";
import { createPageFetcher } from "../service-pages/fetch-page.js";
import { indexServicePages } from "../service-pages/indexing.js";
import { loadServicePageSources } from "../service-pages/sources.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";
import { createModelClients } from "../shared/model-clients.js";
import { repositoryRoot } from "../shared/paths.js";

const config = loadConfig();
const { embeddingClient } = createModelClients(config);
if (!embeddingClient) {
  console.error("Set EMBEDDING_API_KEY in .env first (Voyage AI).");
  process.exit(1);
}

const sources = await loadServicePageSources(
  path.join(repositoryRoot, "service-pages", "sources.yaml"),
);
const databasePool = createDatabasePool(config);
try {
  const summary = await indexServicePages(sources, {
    databasePool,
    embeddingClient,
    fetchPage: createPageFetcher({ cacheFolder: path.join(repositoryRoot, "data", "pages") }),
  });
  for (const page of summary.pages) {
    console.log(
      page.status === "indexed"
        ? `indexed  ${page.chunks} chunks  ${page.url}`
        : `FAILED   ${page.url}: ${page.error} (stored chunks kept)`,
    );
  }
  console.log(`Chunks of pages no longer listed, deleted: ${summary.chunksOfUnlistedPagesDeleted}`);
  process.exitCode = summary.pages.some((page) => page.status === "failed") ? 1 : 0;
} finally {
  await databasePool.end();
}
