import type { FastifyPluginAsync } from "fastify";
import type pg from "pg";
import { isDatabaseReachable } from "../shared/database.js";

type HealthRoutesOptions = { databasePool: pg.Pool };

const healthBody = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["ok", "error"] },
    db: { type: "string", enum: ["up", "down"] },
  },
  required: ["status", "db"],
} as const;

/** Health check: the process answers, and reports whether Postgres is reachable. */
export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (
  fastifyApp,
  { databasePool },
) => {
  fastifyApp.get(
    "/health",
    { schema: { response: { 200: healthBody, 503: healthBody } } },
    async (_request, reply) => {
      const databaseIsUp = await isDatabaseReachable(databasePool);
      reply.code(databaseIsUp ? 200 : 503);

      return {
        status: databaseIsUp ? "ok" : "error",
        db: databaseIsUp ? "up" : "down",
      };
    },
  );
};
