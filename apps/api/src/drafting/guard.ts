/**
 * Output check on a draft. The prompt tells the model to treat report and
 * page text as data; this check does not trust that. It looks for what a
 * successful injection would leave behind: claims without a source, or a
 * link, e-mail address or phone number that none of the sources contain.
 */
export type GuardVerdict = {
  /** pass: show the draft. flagged: show it with the findings. rejected: withhold it. */
  verdict: "pass" | "flagged" | "rejected";
  findings: string[];
};

/**
 * Links with a scheme or www, and bare domains such as "bezahlen-koeln.example/x"
 * (common top-level domains only, so "z.B." or "Str." do not count).
 * The lookbehind skips the domain part of an e-mail address.
 */
const urlPattern =
  /(?:\b(?:https?:\/\/|www\.)[^\s<>()"']+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:de|com|net|org|eu|info|io|example|koeln)\b(?:\/[^\s<>()"']*)?)/gi;
const emailPattern = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gi;
/** German phone numbers as written on city pages: (0221) 221-38141, 0221 / 922-2222, 115. */
const phonePattern = /(?:\+49|\(?0\d{2,5}\)?)[\s/-]*\d[\d\s/-]{3,}\d/g;

export function checkDraft(
  draft: string,
  { citationCount, sourceTexts }: { citationCount: number; sourceTexts: string[] },
): GuardVerdict {
  if (citationCount === 0) {
    return { verdict: "rejected", findings: ["The draft cites no source."] };
  }

  const sources = sourceTexts.join("\n").toLowerCase();
  const sourceDigits = digitsOnly(sources);
  const findings: string[] = [];

  for (const url of draft.match(urlPattern) ?? []) {
    const bare = url
      .toLowerCase()
      .replace(/[.,;:!?]+$/, "")
      .replace(/^https?:\/\//, "");
    if (!sources.includes(bare)) findings.push(`Link not found in the sources: ${url}`);
  }
  for (const email of draft.match(emailPattern) ?? []) {
    if (!sources.includes(email.toLowerCase())) {
      findings.push(`E-mail address not found in the sources: ${email}`);
    }
  }
  for (const phone of draft.match(phonePattern) ?? []) {
    if (!sourceDigits.includes(digitsOnly(phone))) {
      findings.push(`Phone number not found in the sources: ${phone.trim()}`);
    }
  }

  return { verdict: findings.length > 0 ? "flagged" : "pass", findings };
}

function digitsOnly(text: string): string {
  return text.replace(/\D/g, "");
}
