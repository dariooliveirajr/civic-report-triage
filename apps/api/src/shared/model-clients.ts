import { createAnthropicLlmClient } from "./anthropic-llm-client.js";
import type { Config } from "./config.js";
import type { EmbeddingClient } from "./embedding-client.js";
import type { LlmClient } from "./llm-client.js";
import { createVoyageEmbeddingClient } from "./voyage-embedding-client.js";

export type ModelClients = { llmClient?: LlmClient; embeddingClient?: EmbeddingClient };

/** The real clients for the keys that are set; a missing key leaves its client out. */
export function createModelClients(config: Config): ModelClients {
  return {
    llmClient: config.LLM_API_KEY
      ? createAnthropicLlmClient({ apiKey: config.LLM_API_KEY, model: config.LLM_MODEL })
      : undefined,
    embeddingClient: config.EMBEDDING_API_KEY
      ? createVoyageEmbeddingClient({
          apiKey: config.EMBEDDING_API_KEY,
          model: config.EMBEDDING_MODEL,
        })
      : undefined,
  };
}
