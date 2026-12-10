import Fastify, { type FastifyInstance } from "fastify";
import type pg from "pg";
import type { Config } from "./shared/config.js";
import type { ModelClients } from "./shared/model-clients.js";
import { draftRoutes } from "./http/drafts.js";
import { healthRoutes } from "./http/health.js";
import { metaRoutes } from "./http/meta.js";
import { reportRoutes } from "./http/reports.js";

/**
 * Builds the Fastify app without starting it. server.ts calls listen();
 * tests use fastifyApp.inject() instead, so no port is opened.
 * The caller owns the database pool and closes it. Without model clients
 * the app still serves reports; drafting answers 503.
 */
export function buildApp(
  config: Config,
  databasePool: pg.Pool,
  modelClients: ModelClients = {},
): FastifyInstance {
  const fastifyApp = Fastify({ logger: { level: config.LOG_LEVEL } });
  fastifyApp.register(healthRoutes, { databasePool });
  fastifyApp.register(reportRoutes, { databasePool });
  fastifyApp.register(metaRoutes, { databasePool });
  fastifyApp.register(draftRoutes, { databasePool, modelClients });
  return fastifyApp;
}
