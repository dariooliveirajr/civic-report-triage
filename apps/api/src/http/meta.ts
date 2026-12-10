import type { FastifyPluginAsync } from "fastify";
import type pg from "pg";
import { lastSuccessfulImportAt } from "../reports/import-runs.js";
import { koelnSource } from "../reports/open311/koeln.js";
import { countReportsByCategory } from "../reports/report-queries.js";

type MetaRoutesOptions = { databasePool: pg.Pool };

/** Where the data comes from and how old it is, for the "data as of" line in the UI. */
export const metaRoutes: FastifyPluginAsync<MetaRoutesOptions> = async (
  fastifyApp,
  { databasePool },
) => {
  fastifyApp.get("/meta", async () => {
    const [dataAsOf, categories] = await Promise.all([
      lastSuccessfulImportAt(databasePool),
      countReportsByCategory(databasePool),
    ]);
    return {
      dataAsOf,
      source: koelnSource.source,
      sourceUrl: "https://sags-uns.stadt-koeln.de",
      licence: koelnSource.licence,
      licenceUrl: "https://www.govdata.de/dl-de/zero-2-0",
      reportCount: categories.reduce((sum, { count }) => sum + count, 0),
      categories,
    };
  });
};
