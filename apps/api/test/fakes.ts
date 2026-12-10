// In-memory fakes for the model ports (ADR 0003). All tests use these; CI has no API keys.
import { embeddingDimension, type EmbeddingClient } from "../src/shared/embedding-client.js";
import type { AnswerRequest, LlmAnswer, LlmClient } from "../src/shared/llm-client.js";

/**
 * Deterministic bag-of-words vectors: each word adds to one hashed
 * dimension, then the vector is normalised. Texts sharing words are close,
 * so retrieval can be tested without a model.
 */
export function fakeEmbed(text: string): number[] {
  const vector = new Array<number>(embeddingDimension).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    let hash = 0;
    for (const character of word) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
    vector[hash % embeddingDimension]! += 1;
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

export function createFakeEmbeddingClient(): EmbeddingClient & { calls: number } {
  const client = {
    calls: 0,
    embedDocuments: async (texts: string[]) => {
      client.calls += 1;
      return texts.map(fakeEmbed);
    },
    embedQuery: async (text: string) => {
      client.calls += 1;
      return fakeEmbed(text);
    },
  };
  return client;
}

/** Answers with a fixed reply, or with whatever the test computes from the request. */
export function createFakeLlmClient(
  answer: LlmAnswer | ((request: AnswerRequest) => LlmAnswer),
): LlmClient & { requests: AnswerRequest[] } {
  const requests: AnswerRequest[] = [];
  return {
    requests,
    answerFromDocuments: async (request) => {
      requests.push(request);
      return typeof answer === "function" ? answer(request) : answer;
    },
  };
}
