// Creates the integration-test database if it does not exist and migrates it.
// Integration tests empty their tables, so they never use the development
// database. Usage: npm run db:test:prepare (also run by npm run test:integration)
import { execFileSync } from "node:child_process";
import pg from "pg";

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://triage:triage@localhost:5432/triage_test";
const testDatabaseName = new URL(testDatabaseUrl).pathname.slice(1);
if (!/^[a-z_][a-z0-9_]*$/.test(testDatabaseName) || !testDatabaseName.endsWith("_test")) {
  // The tests truncate tables: refuse anything that does not look like a test database.
  throw new Error(
    `TEST_DATABASE_URL must name a database ending in _test, got "${testDatabaseName}"`,
  );
}

const maintenanceUrl = new URL(testDatabaseUrl);
maintenanceUrl.pathname = "/postgres";
const client = new pg.Client({ connectionString: maintenanceUrl.toString() });
await client.connect();
try {
  const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    testDatabaseName,
  ]);
  if (existing.rowCount === 0) {
    // The name is checked above; CREATE DATABASE takes no parameters.
    await client.query(`CREATE DATABASE ${testDatabaseName}`);
    console.log(`Created database ${testDatabaseName}`);
  }
} finally {
  await client.end();
}

execFileSync(
  process.execPath,
  [
    "node_modules/node-pg-migrate/bin/node-pg-migrate.js",
    "up",
    "--migrations-dir",
    "db/migrations",
    "--check-order",
  ],
  {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  },
);
console.log(`Migrated ${testDatabaseName}`);
