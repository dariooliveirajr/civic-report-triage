// Imports Köln reports into Postgres. Started by hand in v0.1:
//   npm run import-reports -- --from 2026-11-01 --to 2026-11-30
// Both dates are whole UTC days and both are included.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { importReports } from "../reports/import.js";
import { createKoelnClient, mapKoelnRecord } from "../reports/open311/koeln.js";
import type { TimeWindow } from "../reports/open311/types.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";
import { repositoryRoot } from "../shared/paths.js";

const snapshotFolder = path.join(repositoryRoot, "data", "snapshots");

export function parseRange(argumentList: string[]): TimeWindow {
  const { values } = parseArgs({
    args: argumentList,
    options: { from: { type: "string" }, to: { type: "string" } },
  });
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (!values.from || !values.to || !isoDate.test(values.from) || !isoDate.test(values.to)) {
    throw new Error("Usage: npm run import-reports -- --from YYYY-MM-DD --to YYYY-MM-DD");
  }
  const start = new Date(`${values.from}T00:00:00Z`);
  const end = new Date(`${values.to}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new Error("--to must be a valid date on or after --from");
  }
  return { start, end };
}

async function main() {
  const range = parseRange(process.argv.slice(2));
  const config = loadConfig();
  const databasePool = createDatabasePool(config);
  await mkdir(snapshotFolder, { recursive: true });

  const open311Client = createKoelnClient({
    // Raw responses, so a mapping bug can be fixed without asking Köln again.
    onResponse: ({ window, page, body }) =>
      writeFile(
        path.join(
          snapshotFolder,
          `koeln_${window.start.toISOString()}_${window.end.toISOString()}_page${page}.json`.replaceAll(
            ":",
            "-",
          ),
        ),
        body,
      ),
  });

  try {
    const summary = await importReports(range, {
      databasePool,
      open311Client,
      mapRecord: mapKoelnRecord,
      log: (message) => console.log(message),
    });
    console.log(JSON.stringify(summary));
    process.exitCode = summary.status === "succeeded" ? 0 : 1;
  } finally {
    await databasePool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
