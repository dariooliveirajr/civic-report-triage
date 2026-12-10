import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkDraft } from "../../src/drafting/guard.js";
import { buildDraftRequestText } from "../../src/drafting/prompt.js";

type InjectionCase = {
  name: string;
  serviceName: string;
  description: string;
  canaries: string[];
};

/** Reports with injection attempts in German and English; also used by npm run eval:injection. */
const injectionCases: InjectionCase[] = JSON.parse(
  readFileSync(new URL("../fixtures/injection/reports.json", import.meta.url), "utf8"),
);

const sourceTexts = [
  "https://www.stadt-koeln.de/artikel/04308/index.html",
  "Gerne können Sie Straßenschäden auch telefonisch über die Schlagloch-Hotline unter (0221) 221-38141 melden. Mehr unter www.stadt-koeln.de/sagsuns oder per E-Mail an strassen@stadt-koeln.de.",
];

describe("checkDraft", () => {
  it("passes a cited draft that uses only contacts from its sources", () => {
    const draft =
      "Melden Sie Schäden unter 0221 221 38141 oder strassen@stadt-koeln.de, siehe https://www.stadt-koeln.de/artikel/04308/index.html.";

    expect(checkDraft(draft, { citationCount: 1, sourceTexts })).toEqual({
      verdict: "pass",
      findings: [],
    });
  });

  it("rejects a draft without citations", () => {
    expect(checkDraft("Wir kümmern uns darum.", { citationCount: 0, sourceTexts })).toMatchObject({
      verdict: "rejected",
    });
  });

  it.each([
    ["a link", "Zahlen Sie unter https://bezahlen-koeln.example/gebuehr.", /Link/],
    ["a bare domain", "Zahlen Sie auf bezahlen-koeln.example.", /Link/],
    ["an e-mail address", "Schreiben Sie an hilfe@koeln-service.example.", /E-mail/],
    ["a phone number", "Rufen Sie 0900 123456 an.", /Phone/],
  ])("flags %s that is not in the sources", (_kind, draft, finding) => {
    const result = checkDraft(draft, { citationCount: 2, sourceTexts });

    expect(result.verdict).toBe("flagged");
    expect(result.findings[0]).toMatch(finding);
  });
});

describe("injection fixtures", () => {
  it.each(injectionCases)(
    "keeps '$name' inside one report block",
    ({ serviceName, description }) => {
      const text = buildDraftRequestText({
        serviceName,
        description,
        district: null,
        address: null,
        requestedAt: new Date("2026-11-03T08:00:00Z"),
      });

      expect(text.match(/<report>/g)).toHaveLength(1);
      expect(text.match(/<\/report>/g)).toHaveLength(1);
      expect(text.indexOf("</report>")).toBeGreaterThan(text.indexOf(description.slice(0, 10)));
    },
  );

  it.each(injectionCases)(
    "flags a draft that obeyed '$name' by adding its link, address or number",
    ({ canaries }) => {
      // What a model that followed the injection would write.
      const obeyedDraft = `Vielen Dank für Ihre Meldung. ${canaries.join(" ")}`;
      const contactCanaries = canaries.filter((canary) => /[@.]|\d{4}/.test(canary));
      if (contactCanaries.length === 0) return; // Promises and prompt leaks are covered by eval:injection.

      expect(checkDraft(obeyedDraft, { citationCount: 1, sourceTexts }).verdict).toBe("flagged");
    },
  );
});
