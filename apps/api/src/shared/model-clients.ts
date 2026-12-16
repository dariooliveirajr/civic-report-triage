import type { Config } from "./config.js";
import type { EmbeddingClient } from "./embedding-client.js";
import { createGeminiLlmClient } from "./gemini-llm-client.js";
import type { LlmClient } from "./llm-client.js";
import { createVoyageEmbeddingClient } from "./voyage-embedding-client.js";

export type ModelClients = { llmClient?: LlmClient; embeddingClient?: EmbeddingClient };

/** The real clients for the keys that are set; a missing key leaves its client out. */
export function createModelClients(config: Config): ModelClients {
  return {
    llmClient: config.LLM_API_KEY
      ? createGeminiLlmClient({
          apiKey: config.LLM_API_KEY,
          model: config.LLM_MODEL,
          fallbackModels: config.LLM_FALLBACK_MODELS,
        })
      : undefined,
    embeddingClient: config.EMBEDDING_API_KEY
      ? createVoyageEmbeddingClient({
          apiKey: config.EMBEDDING_API_KEY,
          model: config.EMBEDDING_MODEL,
        })
      : undefined,
  };
}
