/** One source the model may use; for drafts, one service page chunk. Untrusted text. */
export type SourceDocument = { title: string; text: string };

/** A passage the model quoted from documents[documentIndex]. */
export type CitedPassage = { documentIndex: number; citedText: string };

export type LlmAnswer =
  | { kind: "answer"; text: string; citations: CitedPassage[]; model: string }
  /** The model declined (a safety or policy stop); category as the provider names it. */
  | { kind: "refused"; category: string | null }
  /** The answer hit max_tokens; a cut-off draft is not shown. */
  | { kind: "truncated" };

export type AnswerRequest = {
  system: string;
  documents: SourceDocument[];
  /** The task for the model, with the untrusted report text already delimited. */
  userText: string;
};

/**
 * Port to the LLM API (ADR 0003): Gemini in production, a fake in tests, so
 * CI runs without API keys and drafts in tests are deterministic.
 */
export interface LlmClient {
  answerFromDocuments(request: AnswerRequest): Promise<LlmAnswer>;
}
