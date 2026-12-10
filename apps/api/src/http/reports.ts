import type { FastifyPluginAsync } from "fastify";
import type pg from "pg";
import { getReport, listReports } from "../reports/report-queries.js";
import { applyRules } from "../triage/rules.js";

type ReportRoutesOptions = { databasePool: pg.Pool };

const listQuerySchema = {
  type: "object",
  properties: {
    category: { type: "string", minLength: 1, maxLength: 200 },
    status: { type: "string", enum: ["open", "closed"] },
    page: { type: "integer", minimum: 1, default: 1 },
    pageSize: { type: "integer", minimum: 1, maximum: 100, default: 25 },
  },
} as const;

/** The id path parameter: a positive bigint, so Postgres never sees an invalid value. */
export const reportIdParamsSchema = {
  type: "object",
  properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,17}$" } },
  required: ["id"],
} as const;

type ListQuery = {
  category?: string;
  status?: "open" | "closed";
  page: number;
  pageSize: number;
};

/**
 * Read endpoints for reports. They read only from Postgres; nothing here
 * can reach the Köln API (CLAUDE.md rule, ADR 0001).
 */
export const reportRoutes: FastifyPluginAsync<ReportRoutesOptions> = async (
  fastifyApp,
  { databasePool },
) => {
  fastifyApp.get<{ Querystring: ListQuery }>(
    "/reports",
    { schema: { querystring: listQuerySchema } },
    async (request) => {
      const { reports, total } = await listReports(databasePool, request.query);
      return { reports, total, page: request.query.page, pageSize: request.query.pageSize };
    },
  );

  fastifyApp.get<{ Params: { id: string } }>(
    "/reports/:id",
    { schema: { params: reportIdParamsSchema } },
    async (request, reply) => {
      const report = await getReport(databasePool, request.params.id);
      if (!report) return reply.code(404).send({ error: "Report not found" });
      return applyRules(report);
    },
  );
};
