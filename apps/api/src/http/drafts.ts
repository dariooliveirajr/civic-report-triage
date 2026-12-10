import type { FastifyPluginAsync } from "fastify";
import type pg from "pg";
import { draftReply } from "../drafting/draft.js";
import { getReport } from "../reports/report-queries.js";
import type { ModelClients } from "../shared/model-clients.js";
import { reportIdParamsSchema } from "./reports.js";

type DraftRoutesOptions = { databasePool: pg.Pool; modelClients: ModelClients };

/**
 * POST, because every call asks the LLM again and costs money; a GET could
 * be repeated by a browser or a crawler. The draft is only returned to the
 * caller, never sent anywhere.
 */
export const draftRoutes: FastifyPluginAsync<DraftRoutesOptions> = async (
  fastifyApp,
  { databasePool, modelClients },
) => {
  fastifyApp.post<{ Params: { id: string } }>(
    "/reports/:id/draft",
    { schema: { params: reportIdParamsSchema } },
    async (request, reply) => {
      const { llmClient, embeddingClient } = modelClients;
      if (!llmClient || !embeddingClient) {
        return reply
          .code(503)
          .send({
            error: "Drafting is not configured: LLM_API_KEY and EMBEDDING_API_KEY are needed",
          });
      }
      const report = await getReport(databasePool, request.params.id);
      if (!report) return reply.code(404).send({ error: "Report not found" });

      return draftReply(report, { databasePool, embeddingClient, llmClient });
    },
  );
};
