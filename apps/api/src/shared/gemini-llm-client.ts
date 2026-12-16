import * as zod from "zod";
import type {
  AnswerRequest,
  CitedPassage,
  LlmAnswer,
  LlmClient,
  SourceDocument,
} from "./llm-client.js";

export type GeminiLlmClientOptions = {
  apiKey: string;
  /** LLM_MODEL; default gemini-3.8-flash (stable, on the free tier). */
  model: string;
  /**
   * LLM_FALLBACK_MODELS, tried in order when the model before is overloaded,
   * rate-limited or too slow. Free-tier capacity comes and goes per model.
   */
  fallbackModels?: string[];
  /** For tests: answers instead of the network. */
  fetch?: typeof fetch;
  /** For tests: no real waiting before a retry. */
  sleep?: (milliseconds: number) => Promise<void>;
  /** For tests: the clock the time budget is measured with. */
  now?: () => number;
};

/**
 * All attempts together stay under nginx's 120 s proxy timeout, so a clerk
 * gets an error from the API, not a gateway timeout. One attempt waits 45 s.
 */
const totalBudgetMilliseconds = 100_000;
const attemptTimeoutMilliseconds = 45_000;
const minimumAttemptMilliseconds = 5_000;

/** What the model must return: the draft, and a word-for-word quote per fact it used. */
const answerJsonSchema = {
  type: "object",
  properties: {
    reply: { type: "string", description: "The reply draft." },
    citations: {
      type: "array",
      description: "One entry per fact used in the reply.",
      items: {
        type: "object",
        properties: {
          document: { type: "integer", description: "The number of the document quoted." },
          quote: {
            type: "string",
            description: "One or two sentences copied word for word from that document.",
          },
        },
        required: ["document", "quote"],
      },
    },
  },
  required: ["reply", "citations"],
} as const;

const modelAnswerSchema = zod.object({
  reply: zod.string(),
  citations: zod.array(zod.object({ document: zod.number().int(), quote: zod.string() })),
});

const generateContentResponseSchema = zod.object({
  candidates: zod
    .array(
      zod.object({
        content: zod
          .object({ parts: zod.array(zod.object({ text: zod.string().optional() })).optional() })
          .optional(),
        finishReason: zod.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: zod.object({ blockReason: zod.string().optional() }).optional(),
  modelVersion: zod.string().optional(),
});

/** Finish reasons that mean the model declined; reported as a refusal, not an error. */
const refusalFinishReasons = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "LANGUAGE",
]);

/** Statuses worth another try or the next model: rate limit (likely on the free tier) and overload. */
const retryableStatuses = new Set([429, 500, 503]);

const answerFormatInstruction = `Answer as JSON. "reply" is the reply draft. "citations" lists, for each fact the reply uses, the number of the document it comes from and one or two sentences copied word for word from that document.`;

/** Removes anything that could close or open a document delimiter early. */
function neutraliseDocumentDelimiters(text: string): string {
  return text.replace(/<\/?\s*documents?\b[^>]*>/gi, "[tag removed]");
}

/** The documents as numbered, delimited data, before the task. */
export function renderDocuments(documents: SourceDocument[]): string {
  const rendered = documents.map(
    (document, position) =>
      `<document number="${position + 1}" title="${neutraliseDocumentDelimiters(document.title).replace(/"/g, "'")}">\n${neutraliseDocumentDelimiters(document.text)}\n</document>`,
  );
  return ["<documents>", ...rendered, "</documents>"].join("\n");
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Keeps only quotes that really are in the document they name. Gemini, unlike
 * an API with built-in citations, does not check its quotes, so this does:
 * an invented or misattributed quote is dropped, and a draft left with no
 * citation is withheld by the guard.
 */
export function verifiedCitations(
  citations: { document: number; quote: string }[],
  documents: SourceDocument[],
): CitedPassage[] {
  const verified: CitedPassage[] = [];
  for (const { document, quote } of citations) {
    const source = documents[document - 1];
    const citedText = collapseWhitespace(quote);
    if (!source || citedText === "") continue;
    if (!collapseWhitespace(source.text).includes(citedText)) continue;
    verified.push({ documentIndex: document - 1, citedText });
  }
  return verified;
}

/**
 * Gemini over its REST API (generateContent), with JSON output. On the free
 * tier Google may use the prompts to improve its products; the reports are
 * anonymised open data and the pages are public, so nothing private is sent.
 */
export function createGeminiLlmClient({
  apiKey,
  model,
  fallbackModels = [],
  fetch: fetchFunction = globalThis.fetch,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  now = Date.now,
}: GeminiLlmClientOptions): LlmClient {
  // Without fallbacks the one model gets a second try after a short wait.
  const attemptModels = fallbackModels.length > 0 ? [model, ...fallbackModels] : [model, model];

  async function post(body: object): Promise<{ response: Response; model: string }> {
    const deadline = now() + totalBudgetMilliseconds;
    let lastFailure: Error | undefined;
    for (const [attempt, attemptModel] of attemptModels.entries()) {
      const remaining = deadline - now();
      if (remaining < minimumAttemptMilliseconds) break;
      if (attempt > 0 && attemptModel === attemptModels[attempt - 1]) await sleep(3_000);
      try {
        const response = await fetchFunction(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(attemptModel)}:generateContent`,
          {
            method: "POST",
            // The key goes in a header, never in the URL, so it cannot end up in logs.
            headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(Math.min(attemptTimeoutMilliseconds, remaining)),
          },
        );
        if (!retryableStatuses.has(response.status)) return { response, model: attemptModel };
        lastFailure = new Error(
          `Gemini answered ${response.status} for ${attemptModel}: ${await response.text()}`,
        );
      } catch (error) {
        if (!(error instanceof Error && error.name === "TimeoutError")) throw error;
        lastFailure = new Error(`Gemini did not answer in time for ${attemptModel}`);
      }
    }
    throw lastFailure ?? new Error("Gemini: no time left for an attempt");
  }

  return {
    async answerFromDocuments({ system, documents, userText }: AnswerRequest): Promise<LlmAnswer> {
      const { response, model: answeringModel } = await post({
        systemInstruction: { parts: [{ text: system }] },
        contents: [
          {
            role: "user",
            parts: [
              { text: renderDocuments(documents) },
              { text: `${userText}\n\n${answerFormatInstruction}` },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: answerJsonSchema,
          // Room for the thinking tokens as well as the short reply.
          maxOutputTokens: 8_192,
          // A short reply grounded in given text needs little reasoning.
          thinkingConfig: { thinkingLevel: "LOW" },
        },
      });
      if (!response.ok) {
        throw new Error(`Gemini answered ${response.status}: ${await response.text()}`);
      }

      const body = generateContentResponseSchema.parse(await response.json());
      const blockReason = body.promptFeedback?.blockReason;
      if (blockReason) return { kind: "refused", category: blockReason.toLowerCase() };

      const candidate = body.candidates?.[0];
      const finishReason = candidate?.finishReason ?? "STOP";
      if (finishReason === "MAX_TOKENS") return { kind: "truncated" };
      if (refusalFinishReasons.has(finishReason)) {
        return { kind: "refused", category: finishReason.toLowerCase() };
      }

      const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("");
      let parsedAnswer: zod.infer<typeof modelAnswerSchema>;
      try {
        parsedAnswer = modelAnswerSchema.parse(JSON.parse(text));
      } catch {
        throw new Error(`Gemini returned no valid answer JSON (finish reason ${finishReason})`);
      }

      return {
        kind: "answer",
        text: parsedAnswer.reply.trim(),
        citations: verifiedCitations(parsedAnswer.citations, documents),
        model: body.modelVersion ?? answeringModel,
      };
    },
  };
}
