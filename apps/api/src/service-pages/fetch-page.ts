import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type FetchedPage = { html: string; fetchedAt: Date };

export type PageFetcher = (url: string) => Promise<FetchedPage>;

/**
 * Fetches a page with a timeout and keeps a copy in cacheFolder. Any answer
 * other than 2xx is an error, so a "page not found" page is never indexed.
 */
export function createPageFetcher({
  cacheFolder,
  timeoutMilliseconds = 30_000,
  fetch: fetchFunction = globalThis.fetch,
}: {
  cacheFolder: string;
  timeoutMilliseconds?: number;
  fetch?: typeof fetch;
}): PageFetcher {
  return async (url) => {
    const response = await fetchFunction(url, {
      headers: { "user-agent": "civic-report-triage indexer", accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMilliseconds),
    });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    const html = await response.text();

    await mkdir(cacheFolder, { recursive: true });
    const fileName = `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.html`;
    await writeFile(path.join(cacheFolder, fileName), html);
    return { html, fetchedAt: new Date() };
  };
}
