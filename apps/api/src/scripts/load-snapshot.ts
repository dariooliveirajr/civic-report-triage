// Loads the published reports snapshot into Postgres (ADR 0008). The server
// runs it as the load-reports-snapshot job, because Köln's report site does not
// answer cloud servers. Safe to repeat: reports are upserted.
import { decodeSnapshot, loadSnapshot, snapshotUrl } from "../reports/snapshot.js";
import { loadConfig } from "../shared/config.js";
import { createDatabasePool } from "../shared/database.js";

async function main() {
  const response = await fetch(snapshotUrl, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok)
    throw new Error(`Snapshot download answered ${response.status}: ${snapshotUrl}`);
  const snapshot = decodeSnapshot(Buffer.from(await response.arrayBuffer()));

  const databasePool = createDatabasePool(loadConfig());
  try {
    const summary = await loadSnapshot(databasePool, snapshot);
    console.log(JSON.stringify({ reportsInSnapshot: snapshot.reports.length, ...summary }));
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
