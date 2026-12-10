import Fastify, { type FastifyInstance } from "fastify";
import type pg from "pg";
import type { Config } from "./shared/config.js";
import { healthRoutes } from "./http/health.js";

/**
 * Builds the Fastify app without starting it. server.ts calls listen();
 * tests use fastifyApp.inject() instead, so no port is opened.
 * The caller owns the database pool and closes it.
 */
export function buildApp(config: Config, databasePool: pg.Pool): FastifyInstance {
  const fastifyApp = Fastify({ logger: { level: config.LOG_LEVEL } });
  fastifyApp.register(healthRoutes, { databasePool });
  return fastifyApp;
}
