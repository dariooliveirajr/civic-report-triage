import type pg from "pg";
import type { StoredReport } from "../reports/report-queries.js";
import { retrieve, type RetrievedChunk } from "../service-pages/retrieve.js";
import type { EmbeddingClient } from "../shared/embedding-client.js";
import type { LlmClient } from "../shared/llm-client.js";
import { applyRules, type Classification } from "../triage/rules.js";
import { checkDraft, type GuardVerdict } from "./guard.js";
import { buildDraftRequestText, chunksToDocuments, draftingSystemPrompt } from "./prompt.js";

/** Chunks retrieved per draft. */
export const chunksPerDraft = 5;
/**
 * A chunk from a page that is not listed for the report's category is used
 * only when it is at least this similar. Measured in #15.
 */
export const minimumFallbackScore = 0.5;

export type DraftSource = {
  url: string;
  title: string;
  /** The passage the draft quotes, word for word from the page. */
  citedText: string;
  fetchedAt: Date;
};

export type DraftResult = { classification: Classification } & (
  | {
      status: "drafted";
      draft: string;
      sources: DraftSource[];
      model: string;
      /** "flagged" drafts are shown with the guard's findings. */
      guard: GuardVerdict;
    }
  /** The guard withheld the draft, e.g. because it cites nothing. */
  | { status: "rejected"; draft: null; sources: []; guard: GuardVerdict }
  /** No relevant chunk: the LLM was not called. */
  | { status: "no_source"; draft: null; sources: [] }
  | { status: "refused" | "truncated"; draft: null; sources: [] }
);

export type DraftingDependencies = {
  databasePool: pg.Pool;
  embeddingClient: EmbeddingClient;
  llmClient: LlmClient;
};

/** The chunks a draft may use: those of the report's category, and very close others. */
export function relevantChunks(chunks: RetrievedChunk[]): RetrievedChunk[] {
  return chunks.filter((chunk) => chunk.matchedCategory || chunk.score >= minimumFallbackScore);
}

/**
 * Drafts a reply for one report: rules (pass-through in v0.1), retrieval,
 * then the LLM with the chunks as the only sources. A draft is a suggestion
 * for a clerk; it is returned, never sent anywhere.
 */
export async function draftReply(
  storedReport: StoredReport,
  { databasePool, embeddingClient, llmClient }: DraftingDependencies,
): Promise<DraftResult> {
  const { report, classification } = applyRules(storedReport);
  const chunks = relevantChunks(
    await retrieve(report, chunksPerDraft, { databasePool, embeddingClient }),
  );
  if (chunks.length === 0) {
    return { classification, status: "no_source", draft: null, sources: [] };
  }

  const answer = await llmClient.answerFromDocuments({
    system: draftingSystemPrompt,
    documents: chunksToDocuments(chunks),
    userText: buildDraftRequestText(report),
  });
  if (answer.kind !== "answer") {
    return { classification, status: answer.kind, draft: null, sources: [] };
  }

  const sources = citedSources(answer.citations, chunks);
  const guard = checkDraft(answer.text, {
    citationCount: sources.length,
    // Links to the pages themselves are allowed, as are contacts written on them.
    sourceTexts: chunks.flatMap((chunk) => [chunk.url, chunk.text]),
  });
  if (guard.verdict === "rejected") {
    return { classification, status: "rejected", draft: null, sources: [], guard };
  }
  return {
    classification,
    status: "drafted",
    draft: answer.text,
    sources,
    model: answer.model,
    guard,
  };
}

/** Maps citations back to their chunks; one entry per distinct passage. */
function citedSources(
  citations: { documentIndex: number; citedText: string }[],
  chunks: RetrievedChunk[],
): DraftSource[] {
  const seen = new Set<string>();
  const sources: DraftSource[] = [];
  for (const { documentIndex, citedText } of citations) {
    const chunk = chunks[documentIndex];
    // A citation can only point at a document that was sent; anything else is dropped.
    if (!chunk) continue;
    const key = `${chunk.url}#${chunk.chunkIndex}:${citedText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ url: chunk.url, title: chunk.title, citedText, fetchedAt: chunk.fetchedAt });
  }
  return sources;
}
