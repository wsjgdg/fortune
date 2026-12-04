// Rule-based classification of review comments and prose sentences.
//
// Why a lexicon and not a model:
//   1. A citation tool must be reproducible. Same input -> same clusters -> same citations.
//   2. The taxonomy is auditable. A judge can read this file and know exactly what "defect"
//      means here; they cannot audit a prompt.
//   3. Zero setup. No API key, no egress, no latency budget.
//
// The categories are Bacchelli & Bird's (ICSE 2013), so the output can be read against
// their published distribution instead of against a taxonomy we invented.

import { sentences, truncate } from "./text.js";

/** Bacchelli & Bird 2013 categories, plus `noise` for LGTM-class comments. */
export const CATEGORY = {
  defect: "defect", // they found a bug
  improvement: "improvement", // structure, naming, readability
  clarification: "clarification", // "why is this here?"
  alternative: "alternative", // "why not do X"
  social: "social", // thanks, agreement, tone
  noise: "noise", // LGTM, +1, bot chatter
};

/** Triage severity, orthogonal to category. */
export const SEVERITY = {
  blocking: "blocking",
  question: "question",
  nit: "nit",
};

const NOISE = [
  /^(lgtm|looks good|ship it|\+1|ack|done|fixed|nice|great|thanks|thank you|approved|bump|ping)[\s.!]*$/i,
  /^(i'?ll|i will) (take a look|review this)\b/i,
  /^\[bot\]/i,
  /^(build|ci|pipeline) (passed|succeeded|failed)\b/i,
];

// Note on boundaries: these patterns deliberately have no trailing \b. A trailing boundary
// makes `double[-\s]?charge` fail on "double-charges", which is how the most important
// objection in a payments repo is most often written. The leading \b still stops `bug`
// matching inside `debug`.
const RULES = [
  {
    category: CATEGORY.defect,
    pattern:
      /\b(bugs?|crash(es|ed)?|race conditions?|null pointers?|npe|undefined is not|off[-\s]?by[-\s]?one|memory leaks?|deadlocks?|regressions?|double[-\s]?charg(e|es|ed|ing)|double[-\s]?(spend|submit|bill|pay)|(charg|bill|pay|sent|submit|debit)\w*\s+twice|incorrect(ly)?|wrong (value|result|order|amount)|fails? (when|if|on)|edge cases?|breaks? (when|the)|data loss|overflow|dead code)/i,
  },
  {
    category: CATEGORY.alternative,
    pattern:
      /\b(why not|instead of|have you considered|what about|alternative(ly)?|could we (just )?(use|reuse|extend)|why don'?t we|better to|prefer(red|able)? (to|using)|we (usually|normally|tend to|already have)|there'?s already|reuse the existing|the standard (here )?is)/i,
  },
  {
    category: CATEGORY.clarification,
    pattern:
      /\b(why (is|are|do|does|did|would)|what does|where (is|does)|how does|not sure (i )?(understand|follow)|unclear|can you explain|can you walk me|what'?s the (reason|intent|purpose|point)|is this (intended|expected|needed)|what happens (if|when)|not sure i (understand|follow)|i don'?t follow)/i,
  },
  {
    category: CATEGORY.improvement,
    pattern:
      /\b(rename|extract|simplify|refactor|readab(le|ility)|naming|split (this|it)|inline (this|it)|duplicat(ed|ion)|dry\b|complexity|move (this|it)|should be (a )?(const|let|private|final)|too long|nesting|early return|magic number)/i,
  },
  {
    category: CATEGORY.social,
    pattern:
      /\b(thanks|thank you|nice work|great|agreed|good catch|appreciate|nitpick|👍)\b/i,
  },
];

/** Replies and acknowledgements are discussion, not objections. They must not inflate
 *  a recurrence count — "raised 4 times" has to mean four independent objections. */
const RESPONSE =
  /^(thanks|thank you|added|fixed|updated|done|good catch|agreed|will do|makes sense|fair enough|good point|nice|i'?ll|sure)\b/i;

export function isResponse(text) {
  return RESPONSE.test(String(text || "").trim());
}

const BLOCKING =
  /\b(must|needs? to be|required?|won'?t merge|blocking|blocks? (this|the|merge)|cannot (ship|merge)|can'?t (ship|merge)|before (we )?(ship|merge)|do not merge|critical|not acceptable|has to)\b/i;
const NIT =
  /\b(nit|nitpick|minor|optional|feel free|non[-\s]?blocking|style|whitespace|formatting|tiny|cosmetic|fyi|take it or leave)\b/i;

export function isNoise(text) {
  const s = String(text || "").trim();
  if (!s) return true;
  if (s.length < 8 && !s.includes("?")) return true;
  return NOISE.some((re) => re.test(s));
}

/**
 * @returns {{category: string, severity: string, matched: string|null}}
 */
export function classifyComment(text) {
  const s = String(text || "");
  if (isNoise(s))
    return { category: CATEGORY.noise, severity: SEVERITY.nit, matched: null };

  let category = CATEGORY.improvement;
  let matched = null;
  // Defect first: it is the most specific and the most consequential to mislabel.
  for (const rule of RULES) {
    const m = s.match(rule.pattern);
    if (m) {
      category = rule.category;
      matched = m[0].toLowerCase();
      break;
    }
  }

  let severity = SEVERITY.question;
  if (BLOCKING.test(s)) severity = SEVERITY.blocking;
  else if (NIT.test(s)) severity = SEVERITY.nit;
  // A stated defect is a blocker unless it is phrased as a question. Waiting for the
  // reviewer to also type "blocking" is how a double-charge ships.
  else if (category === CATEGORY.defect && !s.includes("?"))
    severity = SEVERITY.blocking;
  else if (!s.includes("?") && category === CATEGORY.improvement)
    severity = SEVERITY.nit;

  return { category, severity, matched };
}

const GOAL_MARKERS =
  /\b(so that|in order to|so we can|the goal is|we want to|we need to|this (adds|introduces|enables|allows)|purpose|to support|to fix|resolves|closes|fixes|so users can)\b/i;
const DECIDED_MARKERS =
  /\b(we (decided|agreed|chose|settled|went with)|decision:|decided to|agreed to|final(ised|ized)|approved|we'?ll go with|chosen approach|the plan is)\b/i;
const REJECTED_MARKERS =
  /\b(we (decided|agreed)? ?(not|never) to|rejected|ruled out|out of scope|won'?t do|not doing|decided against|instead of (doing|using)|too risky|not worth|dropped)\b/i;
const OPEN_MARKERS =
  /\b(tbd|todo|open question|not sure yet|follow[-\s]?up|need to (decide|figure out)|unresolved|unknown|pending|\?)\b/i;

/**
 * Distil a thread into the four things a reviewer actually needs.
 * Returns cited fragments; never paraphrases, because a paraphrase of a decision is a rumour.
 */
export function extractIntent({ primary = "", thread = [] } = {}) {
  const goal = [];
  const decisions = [];
  const rejected = [];
  const open = [];

  const pool = [{ text: primary, source: "description" }].concat(
    thread.map((c) => ({ text: c.text, source: c.source || "comment" })),
  );

  for (const item of pool) {
    for (const s of sentences(item.text)) {
      if (REJECTED_MARKERS.test(s) && rejected.length < 4) {
        rejected.push({ text: truncate(s, 260), source: item.source });
      } else if (DECIDED_MARKERS.test(s) && decisions.length < 4) {
        decisions.push({ text: truncate(s, 260), source: item.source });
      } else if (GOAL_MARKERS.test(s) && goal.length < 3) {
        goal.push({ text: truncate(s, 260), source: item.source });
      } else if (OPEN_MARKERS.test(s) && open.length < 4) {
        open.push({ text: truncate(s, 200), source: item.source });
      }
    }
  }

  return { goal, decisions, rejected, open };
}

/** Roll clustered objections up into the published distribution, for the demo's "your team
 *  is 61% intent-reconstruction" line. */
export function categoryHistogram(comments) {
  const counts = {};
  let total = 0;
  for (const c of comments) {
    const cls = c.classification || classifyComment(c.text);
    if (cls.category === CATEGORY.noise) continue;
    counts[cls.category] = (counts[cls.category] || 0) + 1;
    total += 1;
  }
  const pct = {};
  for (const [k, v] of Object.entries(counts))
    pct[k] = Math.round((v / total) * 100);
  return { total, counts, pct };
}
