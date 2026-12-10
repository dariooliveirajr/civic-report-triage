import Anthropic from "@anthropic-ai/sdk";
import type { AnswerRequest, CitedPassage, LlmAnswer, LlmClient } from "./llm-client.js";

export type AnthropicLlmClientOptions = {
  apiKey: string;
  /** LLM_MODEL; default claude-opus-5-5. */
  model: string;
  /** For tests: answers instead of the network. */
  fetch?: typeof fetch;
};

/**
 * Claude with citations: every source is a document block with citations
 * enabled, so each quoted passage points back to its chunk. On a refusal
 * the API re-runs the request on a fallback model it picks itself
 * (server-side fallbacks); if that refuses too, the answer is "refused".
 */
export function createAnthropicLlmClient({
  apiKey,
  model,
  fetch,
}: AnthropicLlmClientOptions): LlmClient {
  const anthropic = new Anthropic({ apiKey, ...(fetch ? { fetch } : {}) });

  return {
    async answerFromDocuments({ system, documents, userText }: AnswerRequest): Promise<LlmAnswer> {
      const response = await anthropic.beta.messages.create({
        model,
        max_tokens: 16_000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        // A short reply grounded in given text: medium effort is enough (also Opus 5.5's default).
        output_config: { effort: "medium" },
        system,
        messages: [
          {
            role: "user",
            content: [
              ...documents.map((document): Anthropic.Beta.BetaRequestDocumentBlock => ({
                type: "document",
                source: { type: "text", media_type: "text/plain", data: document.text },
                title: document.title,
                citations: { enabled: true },
              })),
              { type: "text", text: userText },
            ],
          },
        ],
      });

      if (response.stop_reason === "refusal") {
        return { kind: "refused", category: response.stop_details?.category ?? null };
      }
      if (response.stop_reason === "max_tokens") {
        return { kind: "truncated" };
      }

      let text = "";
      const citations: CitedPassage[] = [];
      for (const block of response.content) {
        if (block.type !== "text") continue;
        text += block.text;
        for (const citation of block.citations ?? []) {
          if (citation.type === "char_location") {
            citations.push({
              documentIndex: citation.document_index,
              citedText: citation.cited_text,
            });
          }
        }
      }
      return { kind: "answer", text: text.trim(), citations, model: response.model };
    },
  };
}
