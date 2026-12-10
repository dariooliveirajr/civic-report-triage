// Integration test against the Compose database (npm run test:integration).
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { Report } from "../../src/reports/report.js";
import { upsertReports } from "../../src/reports/repository.js";
import { replacePageChunks } from "../../src/service-pages/repository.js";
import { loadConfig } from "../../src/shared/config.js";
import { createDatabasePool } from "../../src/shared/database.js";
import type { LlmAnswer } from "../../src/shared/llm-client.js";
import { createFakeEmbeddingClient, createFakeLlmClient, fakeEmbed } from "../fakes.js";

const config = loadConfig({
  ...process.env,
  LOG_LEVEL: "silent",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage",
});

const baseReport: Report = {
  serviceRequestId: "1-2026",
  serviceCode: "1.1",
  serviceName: "Wilder Müll",
  description: "Sperrmüll liegt seit Tagen am Straßenrand",
  address: null,
  district: "Ehrenfeld",
  lat: null,
  lon: null,
  status: "open",
  requestedAt: new Date("2026-11-03T08:00:00Z"),
  updatedAt: null,
  mediaUrl: null,
  raw: {},
  source: "sags-uns.stadt-koeln.de",
  licence: "dl-de/zero-2-0",
  fetchedAt: new Date("2026-12-10T12:00:00Z"),
};
const chunkText =
  "Wilder Müll: Die AWB entfernt Sperrmüll am Straßenrand in der Regel innerhalb von drei Werktagen.";
const fetchedAt = new Date("2026-12-10T12:00:00Z");

const draftedAnswer: LlmAnswer = {
  kind: "answer",
  text: "Vielen Dank für Ihre Meldung. Die AWB entfernt den Müll in der Regel innerhalb von drei Werktagen.",
  citations: [
    {
      documentIndex: 0,
      citedText:
        "Die AWB entfernt Sperrmüll am Straßenrand in der Regel innerhalb von drei Werktagen.",
    },
    { documentIndex: 7, citedText: "points at a document that was never sent" },
  ],
  model: "claude-opus-5-5",
};

describe("POST /reports/:id/draft", () => {
  const databasePool = createDatabasePool(config);
  let reportIds: Record<string, string>;

  beforeAll(async () => {
    await databasePool.query("TRUNCATE reports, service_page_chunks");
    await upsertReports(databasePool, [
      baseReport,
      {
        ...baseReport,
        serviceRequestId: "2-2026",
        serviceName: "Sexistische Werbung",
        description: "Plakat an der Haltestelle",
      },
    ]);
    await replacePageChunks(databasePool, "https://www.stadt-koeln.de/muell.html", [
      {
        url: "https://www.stadt-koeln.de/muell.html",
        chunkIndex: 0,
        title: "Wilder Müll",
        categories: ["Wilder Müll"],
        text: chunkText,
        embedding: fakeEmbed(chunkText),
        source: "www.stadt-koeln.de",
        licence: "© Stadt Köln",
        fetchedAt,
      },
    ]);
    const rows = await databasePool.query<{ id: string; service_request_id: string }>(
      "SELECT id::text, service_request_id FROM reports",
    );
    reportIds = Object.fromEntries(rows.rows.map((row) => [row.service_request_id, row.id]));
  });

  afterAll(() => databasePool.end());

  let fastifyApp: FastifyInstance;
  beforeEach(() => fastifyApp?.close());

  function appWith(answer: LlmAnswer) {
    const llmClient = createFakeLlmClient(answer);
    fastifyApp = buildApp(config, databasePool, {
      llmClient,
      embeddingClient: createFakeEmbeddingClient(),
    });
    return llmClient;
  }

  it("drafts from the category's chunks and maps citations to page, passage and fetch time", async () => {
    const llmClient = appWith(draftedAnswer);

    const response = await fastifyApp.inject({
      method: "POST",
      url: `/reports/${reportIds["1-2026"]}/draft`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      classification: {},
      status: "drafted",
      draft: draftedAnswer.kind === "answer" ? draftedAnswer.text : "",
      model: "claude-opus-5-5",
      guard: { verdict: "pass", findings: [] },
      sources: [
        {
          url: "https://www.stadt-koeln.de/muell.html",
          title: "Wilder Müll",
          citedText:
            "Die AWB entfernt Sperrmüll am Straßenrand in der Regel innerhalb von drei Werktagen.",
          fetchedAt: fetchedAt.toISOString(),
        },
      ],
    });
    expect(llmClient.requests[0]?.documents).toEqual([{ title: "Wilder Müll", text: chunkText }]);
    expect(llmClient.requests[0]?.userText).toContain("<report>");
  });

  it("answers no_source without calling the LLM when no chunk fits", async () => {
    const llmClient = appWith(draftedAnswer);

    const response = await fastifyApp.inject({
      method: "POST",
      url: `/reports/${reportIds["2-2026"]}/draft`,
    });

    expect(response.json()).toMatchObject({ status: "no_source", draft: null, sources: [] });
    expect(llmClient.requests).toHaveLength(0);
  });

  it("passes a refusal on without a draft", async () => {
    appWith({ kind: "refused", category: null });

    const response = await fastifyApp.inject({
      method: "POST",
      url: `/reports/${reportIds["1-2026"]}/draft`,
    });

    expect(response.json()).toMatchObject({ status: "refused", draft: null, sources: [] });
  });

  it("answers 404 for an unknown report", async () => {
    appWith(draftedAnswer);

    const response = await fastifyApp.inject({ method: "POST", url: "/reports/999999999/draft" });

    expect(response.statusCode).toBe(404);
  });

  it("answers 503 when the model API keys are missing", async () => {
    fastifyApp = buildApp(config, databasePool);

    const response = await fastifyApp.inject({
      method: "POST",
      url: `/reports/${reportIds["1-2026"]}/draft`,
    });

    expect(response.statusCode).toBe(503);
  });
});
