// Live check of both model APIs with the keys in .env. Uses the free tiers
// (Gemini, Voyage); never run in CI. Usage: npm run llm:smoke
import { loadConfig } from "../shared/config.js";
import { createModelClients } from "../shared/model-clients.js";

const config = loadConfig();
const { llmClient, embeddingClient } = createModelClients(config);
if (!llmClient || !embeddingClient) {
  console.error("Set LLM_API_KEY and EMBEDDING_API_KEY in .env first.");
  process.exit(1);
}

const [documentVector] = await embeddingClient.embedDocuments([
  "Sperrmüll können Sie online bei der AWB anmelden.",
]);
const queryVector = await embeddingClient.embedQuery("Wo melde ich Sperrmüll an?");
console.log(`Embeddings: ${documentVector?.length} and ${queryVector.length} dimensions`);

const answer = await llmClient.answerFromDocuments({
  system: "Answer in German, in one sentence, using only the documents.",
  documents: [
    { title: "AWB Sperrmüll", text: "Sperrmüll können Sie online bei der AWB anmelden." },
  ],
  userText: "Wo melde ich Sperrmüll an?",
});
console.log(JSON.stringify(answer, null, 2));
