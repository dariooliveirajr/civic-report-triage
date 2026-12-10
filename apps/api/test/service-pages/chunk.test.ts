import { describe, expect, it } from "vitest";
import { chunkParagraphs } from "../../src/service-pages/chunk.js";

const size = { maximumCharacters: 100, overlapCharacters: 30 };

describe("chunkParagraphs", () => {
  it("keeps short text in one chunk", () => {
    expect(chunkParagraphs(["eins", "zwei"], size)).toEqual(["eins\nzwei"]);
  });

  it("cuts between paragraphs and repeats the last one as overlap", () => {
    const paragraphs = ["a".repeat(60), "b".repeat(20), "c".repeat(60)];

    expect(chunkParagraphs(paragraphs, size)).toEqual([
      `${"a".repeat(60)}\n${"b".repeat(20)}`,
      `${"b".repeat(20)}\n${"c".repeat(60)}`,
    ]);
  });

  it("splits a paragraph longer than a chunk at sentence ends", () => {
    const sentence = "Dies ist ein Satz mit etwa vierzig Zeichen. ";
    const chunks = chunkParagraphs([sentence.repeat(5)], size);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= size.maximumCharacters)).toBe(true);
  });

  it("never makes a chunk longer than the maximum, even without sentence ends", () => {
    const chunks = chunkParagraphs(["x".repeat(250)], size);

    expect(chunks.every((chunk) => chunk.length <= size.maximumCharacters)).toBe(true);
    expect(chunks.join("").replace(/\n/g, "")).toContain("x".repeat(100));
  });

  it("returns no chunk for no text", () => {
    expect(chunkParagraphs([], size)).toEqual([]);
  });
});
