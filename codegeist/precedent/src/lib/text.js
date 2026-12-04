// Lexical primitives. No dependencies, deterministic, unit-testable.
// Everything downstream (clustering, ranking) is built on these four functions.

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "then",
  "than",
  "that",
  "this",
  "these",
  "those",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "am",
  "do",
  "does",
  "did",
  "done",
  "have",
  "has",
  "had",
  "having",
  "will",
  "would",
  "should",
  "could",
  "can",
  "may",
  "might",
  "must",
  "shall",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "for",
  "with",
  "from",
  "as",
  "into",
  "about",
  "over",
  "under",
  "again",
  "further",
  "once",
  "here",
  "there",
  "when",
  "where",
  "why",
  "how",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "such",
  "no",
  "nor",
  "not",
  "only",
  "own",
  "same",
  "so",
  "too",
  "very",
  "just",
  "now",
  "also",
  "it",
  "its",
  "we",
  "our",
  "us",
  "you",
  "your",
  "i",
  "my",
  "me",
  "he",
  "she",
  "they",
  "them",
  "their",
  "his",
  "her",
  "what",
  "which",
  "who",
  "whom",
  "because",
  "while",
  "during",
  "before",
  "after",
  "above",
  "below",
  "up",
  "down",
  "out",
  "off",
  "yes",
  "ok",
  "okay",
  "please",
  "think",
  "like",
  "want",
  "need",
  "make",
  "get",
  "got",
  "use",
  "used",
  "using",
  "one",
  "two",
  "let",
  "lets",
  "let's",
  "see",
  "look",
  "looks",
  "seems",
  "really",
  "actually",
  "maybe",
  "sure",
  "well",
  "still",
  "even",
  "much",
  "many",
  "lot",
  "thing",
  "things",
  "way",
]);

/** Split identifiers into their parts: `chargeIdempotencyKey` -> charge, idempotency, key */
function splitIdentifier(token) {
  return token
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Fold inflections so the same objection written twice compares equal.
 * `double-charges`, `charged`, `charge` and `charging` all reduce to `charg`; without this
 * a reviewer restating the same objection in a different tense looks like a new one, and
 * recurrence — the whole point of the app — is undercounted.
 */
function stem(word) {
  let s = word;
  if (s.length <= 4) return s;
  if (s.endsWith("ies")) s = `${s.slice(0, -3)}y`;
  else if (s.endsWith("ing") && s.length > 6) s = s.slice(0, -3);
  else if (s.endsWith("ed") && s.length > 5) s = s.slice(0, -2);
  else if (s.endsWith("es") && s.length > 5) s = s.slice(0, -2);
  else if (s.endsWith("s") && !s.endsWith("ss") && s.length > 4)
    s = s.slice(0, -1);
  if (s.endsWith("e") && s.length > 5) s = s.slice(0, -1);
  return s;
}

/**
 * Tokenize review prose into comparable terms.
 * Keeps both the whole identifier and its parts, so `chargeIdempotencyKey`
 * matches a comment that says only "idempotency key".
 */
export function tokenize(text) {
  if (!text) return [];
  const prose = String(text)
    .replace(/```[\s\S]*?```/g, " ") // fenced code carries no semantic signal
    .replace(/https?:\/\/\S+/g, " ") // urls
    .toLowerCase();

  const out = new Set();
  for (const raw of prose.split(/[^a-z0-9_]+/)) {
    if (!raw || raw.length < 3) continue;
    if (/^\d+$/.test(raw)) continue;
    if (STOPWORDS.has(raw)) continue;
    out.add(stem(raw));
    for (const part of splitIdentifier(raw)) {
      if (part.length >= 3 && !STOPWORDS.has(part) && !/^\d+$/.test(part))
        out.add(stem(part));
    }
  }
  return [...out];
}

/** Jaccard similarity over two token collections. Symmetric, in [0,1]. */
export function jaccard(a, b) {
  const A = a instanceof Set ? a : new Set(a);
  const B = b instanceof Set ? b : new Set(b);
  if (A.size === 0 || B.size === 0) return 0;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared += 1;
  return shared / (A.size + B.size - shared);
}

/**
 * Similarity tuned for prose of different lengths.
 *
 * Jaccard alone punishes asymmetry: "double-charge on retry, needs an idempotency key" and
 * "no idempotency key on this path, a retry double charges" say the same thing but score 0.25,
 * because one is twice as long. The overlap coefficient (shared / smaller set) fixes that, so
 * a comment joins a cluster on either a balanced match or a contained one.
 *
 * @returns {{jaccard: number, overlap: number, shared: number, match: boolean}}
 */
export function similarity(a, b, options = {}) {
  const { jaccardMin = 0.3, overlapMin = 0.6, minShared = 3 } = options;
  const A = a instanceof Set ? a : new Set(a);
  const B = b instanceof Set ? b : new Set(b);
  if (A.size === 0 || B.size === 0)
    return { jaccard: 0, overlap: 0, shared: 0, match: false };

  let shared = 0;
  for (const t of A) if (B.has(t)) shared += 1;
  const j = shared / (A.size + B.size - shared);
  const o = shared / Math.min(A.size, B.size);

  // Two unrelated short comments can share three terms by accident; require a floor.
  const match = j >= jaccardMin || (o >= overlapMin && shared >= minShared);
  return { jaccard: j, overlap: o, shared, match };
}

/** Sentence split that survives abbreviations like "e.g." and "vs." */
export function sentences(text) {
  if (!text) return [];
  return String(text)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\r/g, "")
    .split(/(?<=[.!?])\s+(?=[A-Z"'(\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

export function truncate(text, max = 220) {
  const s = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}
