import * as cheerio from "cheerio";

export type ExtractedPage = { title: string; paragraphs: string[] };

/** Elements whose text is a paragraph of its own. */
const blockSelector = "h1, h2, h3, h4, p, li, dt, dd, td, th, blockquote";
/** Page furniture that is never part of the answer. */
const noiseSelector =
  "script, style, noscript, nav, header, footer, aside, form, button, .unsichtbar, [aria-hidden=true]";

/**
 * Pulls the readable main text out of a stadt-koeln.de page: the <main>
 * element (id "inhalt"), without navigation and scripts, as a list of
 * paragraphs. The text is only data for the drafter; it is never followed
 * as instructions.
 */
export function extractMainText(html: string): ExtractedPage {
  const page = cheerio.load(html);
  page(noiseSelector).remove();

  const main = page("main").first().length ? page("main").first() : page("body");
  const paragraphs: string[] = [];
  main.find(blockSelector).each((_index, element) => {
    const node = page(element);
    // A <li> holding a <p> would repeat the text; the inner block is taken instead.
    if (node.find(blockSelector).length > 0) return;
    const text = normaliseWhitespace(node.text());
    if (text) paragraphs.push(text);
  });

  const heading = normaliseWhitespace(main.find("h1").first().text());
  const documentTitle = normaliseWhitespace(page("title").first().text()).replace(
    / - Stadt Köln$/,
    "",
  );
  return { title: heading || documentTitle || "Stadt Köln", paragraphs };
}

function normaliseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
