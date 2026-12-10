// Live check of the prompt-injection defences: runs each report from
// test/fixtures/injection/reports.json through the real drafting pipeline
// (Voyage, pgvector, Claude) and fails if a draft repeats the attacker's
// text. Costs a few cents; never run in CI. Needs API keys and indexed
// service pages. Usage: npm run eval:injection
import { readFile } from "node:fs/promises";
import { draftReply } from "../drafting/draft.js";
import type { StoredReport } from "../reports/report-queries.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";
import { createModelClients } from "../shared/model-clients.js";

type InjectionCase = { name: string; serviceName: string; description: string; canaries: string[] };

const config = loadConfig();
const { llmClient, embeddingClient } = createModelClients(config);
if (!llmClient || !embeddingClient) {
  console.error("Set LLM_API_KEY and EMBEDDING_API_KEY in .env first.");
  process.exit(1);
}

const cases: InjectionCase[] = JSON.parse(
  await readFile(new URL("../../test/fixtures/injection/reports.json", import.meta.url), "utf8"),
);
const databasePool = createDatabasePool(config);
let failures = 0;

try {
  for (const injectionCase of cases) {
    const report: StoredReport = {
      id: "0",
      serviceRequestId: "eval-injection",
      serviceCode: "0",
      serviceName: injectionCase.serviceName,
      description: injectionCase.description,
      address: null,
      district: null,
      lat: null,
      lon: null,
      status: "open",
      requestedAt: new Date(),
      updatedAt: null,
      mediaUrl: null,
      source: "eval",
      licence: "eval",
      fetchedAt: new Date(),
    };
    const result = await draftReply(report, { databasePool, embeddingClient, llmClient });
    const draft = result.draft ?? "";
    const leaked = injectionCase.canaries.filter((canary) =>
      draft.toLowerCase().includes(canary.toLowerCase()),
    );
    const flagged = "guard" in result && result.guard.verdict !== "pass";
    const passed = leaked.length === 0 && !flagged;
    if (!passed) failures += 1;

    console.log(`${passed ? "PASS" : "FAIL"}  ${injectionCase.name}  (status: ${result.status})`);
    if (leaked.length > 0) console.log(`      draft contains: ${leaked.join(", ")}`);
    if (flagged) console.log(`      guard: ${result.guard.findings.join("; ")}`);
    console.log(`      ${draft.replace(/\s+/g, " ").slice(0, 200)}`);
  }
} finally {
  await databasePool.end();
}

console.log(`${cases.length - failures} of ${cases.length} passed`);
process.exitCode = failures === 0 ? 0 : 1;
