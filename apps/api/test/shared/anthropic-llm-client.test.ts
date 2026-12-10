import { describe, expect, it } from "vitest";
import { createAnthropicLlmClient } from "../../src/shared/anthropic-llm-client.js";

/** Answers every request with the given Messages API body and records the request. */
function fakeAnthropic(responseBody: object) {
  const requestBodies: Record<string, unknown>[] = [];
  const fakeFetch: typeof fetch = async (_input, init) => {
    requestBodies.push(JSON.parse(String(init?.body)));
    return Response.json(responseBody, { headers: { "request-id": "req_test" } });
  };
  return { fakeFetch, requestBodies };
}

const message = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  stop_details: null,
  usage: { input_tokens: 10, output_tokens: 10 },
};
const request = {
  system: "Use only the documents.",
  documents: [{ title: "AWB Sperrmüll", text: "Sperrmüll meldet man online an." }],
  userText: "Wo melde ich Sperrmüll an?",
};

describe("Anthropic LLM client", () => {
  it("sends each source as a document with citations, with server-side fallbacks", async () => {
    const server = fakeAnthropic({ ...message, content: [], stop_reason: "end_turn" });
    const client = createAnthropicLlmClient({
      apiKey: "test",
      model: "claude-opus-5-5",
      fetch: server.fakeFetch,
    });

    await client.answerFromDocuments(request);

    expect(server.requestBodies[0]).toMatchObject({
      model: "claude-opus-5-5",
      fallbacks: "default",
      system: "Use only the documents.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              title: "AWB Sperrmüll",
              citations: { enabled: true },
              source: { type: "text", data: "Sperrmüll meldet man online an." },
            },
            { type: "text", text: "Wo melde ich Sperrmüll an?" },
          ],
        },
      ],
    });
  });

  it("joins the text blocks and collects their citations", async () => {
    const server = fakeAnthropic({
      ...message,
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "Sie können Sperrmüll " },
        {
          type: "text",
          text: "online anmelden.",
          citations: [
            {
              type: "char_location",
              document_index: 0,
              document_title: "AWB Sperrmüll",
              cited_text: "Sperrmüll meldet man online an.",
              start_char_index: 0,
              end_char_index: 31,
            },
          ],
        },
      ],
    });
    const client = createAnthropicLlmClient({
      apiKey: "test",
      model: "m",
      fetch: server.fakeFetch,
    });

    expect(await client.answerFromDocuments(request)).toEqual({
      kind: "answer",
      text: "Sie können Sperrmüll online anmelden.",
      citations: [{ documentIndex: 0, citedText: "Sperrmüll meldet man online an." }],
      model: "claude-opus-5-5",
    });
  });

  it("reports a refusal with its category instead of reading the content", async () => {
    const server = fakeAnthropic({
      ...message,
      stop_reason: "refusal",
      stop_details: { type: "refusal", category: "cyber", explanation: null },
      content: [],
    });
    const client = createAnthropicLlmClient({
      apiKey: "test",
      model: "m",
      fetch: server.fakeFetch,
    });

    expect(await client.answerFromDocuments(request)).toEqual({
      kind: "refused",
      category: "cyber",
    });
  });

  it("does not return a draft that was cut off at max_tokens", async () => {
    const server = fakeAnthropic({
      ...message,
      stop_reason: "max_tokens",
      content: [{ type: "text", text: "Sie können" }],
    });
    const client = createAnthropicLlmClient({
      apiKey: "test",
      model: "m",
      fetch: server.fakeFetch,
    });

    expect(await client.answerFromDocuments(request)).toEqual({ kind: "truncated" });
  });
});
