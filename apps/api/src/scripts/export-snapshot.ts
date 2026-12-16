// Writes every stored report to data/reports-snapshot.json.gz, for the server
// to load (ADR 0008). Run after an import, on a machine Köln answers:
//   npm run publish-snapshot   (exports, then uploads to the GitHub release)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { encodeSnapshot, exportSnapshot, snapshotFileName } from "../reports/snapshot.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";
import { repositoryRoot } from "../shared/paths.js";

export const snapshotPath = path.join(repositoryRoot, "data", snapshotFileName);

async function main() {
  const databasePool = createDatabasePool(loadConfig());
  try {
    const snapshot = await exportSnapshot(databasePool);
    const compressed = encodeSnapshot(snapshot);
    await mkdir(path.dirname(snapshotPath), { recursive: true });
    await writeFile(snapshotPath, compressed);
    console.log(
      `${snapshot.reports.length} reports, imported ${snapshot.importRun.finishedAt.toISOString()}, ` +
        `${Math.round(compressed.length / 1024)} KiB: ${snapshotPath}`,
    );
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
