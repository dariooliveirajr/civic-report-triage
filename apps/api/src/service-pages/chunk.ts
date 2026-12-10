/**
 * About 4 characters per token for German text: 2,400 characters are about
 * 600 tokens, inside the planned 500–800. The overlap repeats the end of the
 * previous chunk, so a sentence on a border is found from both sides.
 */
export const defaultChunkSize = { maximumCharacters: 2_400, overlapCharacters: 400 };

/**
 * Splits paragraphs into chunks of at most maximumCharacters, cutting
 * between paragraphs where possible and inside a paragraph only when it
 * is longer than a chunk.
 */
export function chunkParagraphs(
  paragraphs: string[],
  { maximumCharacters, overlapCharacters } = defaultChunkSize,
): string[] {
  const pieces = paragraphs.flatMap((paragraph) => splitLongText(paragraph, maximumCharacters));
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const piece of pieces) {
    if (current.length > 0 && currentLength + piece.length + 1 > maximumCharacters) {
      chunks.push(current.join("\n"));
      // Carry the last pieces over as overlap, as long as they fit.
      const overlap: string[] = [];
      let overlapLength = 0;
      for (const previous of [...current].reverse()) {
        if (overlapLength + previous.length > overlapCharacters) break;
        overlap.unshift(previous);
        overlapLength += previous.length + 1;
      }
      current = overlap;
      currentLength = overlapLength;
    }
    current.push(piece);
    currentLength += piece.length + 1;
  }
  if (current.length > 0) chunks.push(current.join("\n"));
  return chunks;
}

/** Cuts a paragraph longer than one chunk at sentence ends, or hard if there are none. */
function splitLongText(text: string, maximumCharacters: number): string[] {
  if (text.length <= maximumCharacters) return [text];
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  const parts: string[] = [];
  let part = "";
  for (const sentence of sentences) {
    if (part && part.length + sentence.length > maximumCharacters) {
      parts.push(part.trim());
      part = "";
    }
    if (sentence.length > maximumCharacters) {
      for (let start = 0; start < sentence.length; start += maximumCharacters) {
        parts.push(sentence.slice(start, start + maximumCharacters).trim());
      }
    } else {
      part += sentence;
    }
  }
  if (part.trim()) parts.push(part.trim());
  return parts;
}
