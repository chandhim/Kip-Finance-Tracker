/**
 * FR-6 Merchant Normalisation & Edit Distance (Section 9.2)
 * Lowercase, strip branch/location suffixes, punctuation and numbers.
 * Example: "KEELLS SUPER - NUGEGODA 042" -> "keells super"
 */

const LEGAL_SUFFIXES = new Set([
  "pvt",
  "ltd",
  "limited",
  "llc",
  "inc",
  "plc",
  "co",
  "corp",
  "branch",
  "br",
  "outlet",
  "store",
  "no",
]);

export function normalizeMerchant(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }

  let s = raw.toLowerCase().trim();
  if (!s) {
    return null;
  }

  // Strip branch/location suffix after " - ", " – ", " | ", " / ", " @ "
  const separatorMatch = s.match(/^(.+?)\s+(?:[-–—|/@])\s+.+$/);
  if (separatorMatch && separatorMatch[1].trim().length >= 2) {
    s = separatorMatch[1].trim();
  }

  // Strip parenthetical branch/code tags e.g. "(Nugegoda)" or "(042)"
  s = s.replace(/\([^)]*\)/g, " ");

  // Strip store numbers / hashtags and digits
  s = s.replace(/#\s*\w+/g, " ");
  s = s.replace(/\d+/g, " ");

  // Replace punctuation with spaces (keep letters incl. Sinhala/Tamil unicode letters)
  s = s.replace(/[^\p{L}\s]/gu, " ");

  // Collapse whitespace and drop trailing legal/branch tokens
  const tokens = s
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  while (tokens.length > 1 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }

  const result = tokens.join(" ").trim();
  return result.length > 0 ? result : null;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

export function merchantsMatch(
  predicted: string | null | undefined,
  expected: string | null | undefined,
  maxDistance: number = 2,
): boolean {
  const normA = normalizeMerchant(predicted);
  const normB = normalizeMerchant(expected);
  if (normA === null && normB === null) {
    return true;
  }
  if (normA === null || normB === null) {
    return false;
  }
  return normA === normB || levenshteinDistance(normA, normB) <= maxDistance;
}
