import { readFile } from "node:fs/promises";
import * as zod from "zod";
import { parse as parseYaml } from "yaml";

const defaultLicence = "© Stadt Köln; quoted with a link to the page";

const servicePageSourceSchema = zod.object({
  url: zod.url({ protocol: /^https$/ }),
  categories: zod.array(zod.string().min(1)).min(1),
  department: zod.string().min(1),
  licence: zod.string().min(1).default(defaultLicence),
});

const sourcesFileSchema = zod.array(servicePageSourceSchema).superRefine((sources, context) => {
  const seen = new Set<string>();
  for (const [index, { url }] of sources.entries()) {
    if (seen.has(url)) {
      context.addIssue({ code: "custom", path: [index, "url"], message: `Listed twice: ${url}` });
    }
    seen.add(url);
  }
});

export type ServicePageSource = zod.infer<typeof servicePageSourceSchema>;

/** Reads and validates service-pages/sources.yaml. Only pages listed there are indexed. */
export async function loadServicePageSources(filePath: string): Promise<ServicePageSource[]> {
  const result = sourcesFileSchema.safeParse(parseYaml(await readFile(filePath, "utf8")));
  if (!result.success) {
    throw new Error(`Invalid ${filePath}:\n${zod.prettifyError(result.error)}`);
  }
  return result.data;
}
