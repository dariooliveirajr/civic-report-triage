import { loadConfig } from "../src/shared/config.js";

/**
 * Config for integration tests. They empty tables, so they use their own
 * database (triage_test), never the development one in DATABASE_URL.
 * npm run test:integration creates and migrates it first.
 */
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage_test";
if (!new URL(testDatabaseUrl).pathname.endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must name a database ending in _test; the tests empty tables");
}

export const testConfig = loadConfig({
  ...process.env,
  LOG_LEVEL: "silent",
  DATABASE_URL: testDatabaseUrl,
});
