import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadServicePageSources } from "../../src/service-pages/sources.js";

function writeSources(yaml: string): string {
  const filePath = path.join(mkdtempSync(path.join(tmpdir(), "sources-")), "sources.yaml");
  writeFileSync(filePath, yaml);
  return filePath;
}

describe("loadServicePageSources", () => {
  it("reads the repository's sources.yaml", async () => {
    const sources = await loadServicePageSources(
      new URL("../../../../service-pages/sources.yaml", import.meta.url).pathname,
    );

    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every(({ url }) => url.startsWith("https://"))).toBe(true);
  });

  it("fills in the default licence", async () => {
    const sources = await loadServicePageSources(
      writeSources(`- url: https://www.stadt-koeln.de/a.html\n  categories: [Graffiti]\n  department: Amt\n`),
    );

    expect(sources[0]?.licence).toMatch(/Stadt Köln/);
  });

  it.each([
    ["plain http", `- url: http://www.stadt-koeln.de/a.html\n  categories: [Graffiti]\n  department: Amt\n`],
    ["no categories", `- url: https://www.stadt-koeln.de/a.html\n  categories: []\n  department: Amt\n`],
    [
      "a page listed twice",
      `- url: https://www.stadt-koeln.de/a.html\n  categories: [A]\n  department: Amt\n` +
        `- url: https://www.stadt-koeln.de/a.html\n  categories: [B]\n  department: Amt\n`,
    ],
  ])("refuses %s", async (_case, yaml) => {
    await expect(loadServicePageSources(writeSources(yaml))).rejects.toThrow(/Invalid/);
  });
});
