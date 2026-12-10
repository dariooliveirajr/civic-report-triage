import { buildApp } from "./app.js";
import { loadConfig, type Config } from "./shared/config.js";
import { createDatabasePool } from "./shared/database.js";
import { createModelClients } from "./shared/model-clients.js";

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  // Fail fast: never start with bad config.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const databasePool = createDatabasePool(config);
const fastifyApp = buildApp(config, databasePool, createModelClients(config));

// An idle connection can fail (Postgres restarts). Without a listener the
// pool's "error" event would crash the process; the next query reconnects.
// Logs message and code only: the error carries the pg client with its connection settings.
databasePool.on("error", (error: Error & { code?: string }) =>
  fastifyApp.log.error(
    { message: error.message, code: error.code },
    "Idle database connection failed",
  ),
);
// Runs on close(): finish requests first, then close the connections.
fastifyApp.addHook("onClose", () => databasePool.end());

// Graceful shutdown: Ctrl+C sends SIGINT, Docker/ECS send SIGTERM.
// close() stops new connections and lets requests in progress finish.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    fastifyApp.log.info({ signal }, "Shutting down");
    fastifyApp.close().then(
      () => process.exit(0),
      (error: unknown) => {
        fastifyApp.log.error(error, "Shutdown failed");
        process.exit(1);
      },
    );
  });
}

try {
  await fastifyApp.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  fastifyApp.log.error(error, "Server failed to start");
  process.exit(1);
}
