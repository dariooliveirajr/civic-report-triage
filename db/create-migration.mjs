// Creates an empty SQL migration whose first line is its own name, so the
// name can be copied for `npm run db:migrate:down -- <name>`.
// Usage: npm run db:migration:create -- <title>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const migrationTitle = process.argv.slice(2).join("-");
if (!migrationTitle) {
  console.error("Usage: npm run db:migration:create -- <title>");
  process.exit(1);
}

const toolOutput = execFileSync(
  process.execPath,
  [
    "node_modules/node-pg-migrate/bin/node-pg-migrate.js",
    "create",
    migrationTitle,
    "--migrations-dir",
    "db/migrations",
    "--migration-file-language",
    "sql",
  ],
  { encoding: "utf8" },
);

const createdPath = toolOutput.match(/Created migration -- (.+\.sql)/)?.[1];
if (!createdPath) {
  throw new Error(`Could not find the created file in the tool output:\n${toolOutput}`);
}

const migrationName = path.basename(createdPath, ".sql");
writeFileSync(createdPath, `-- Migration: ${migrationName}\n${readFileSync(createdPath, "utf8")}`);
console.log(`Created ${createdPath}`);
