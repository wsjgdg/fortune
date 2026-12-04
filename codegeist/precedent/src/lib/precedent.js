// The join that does not exist anywhere else: changed file paths -> the objections
// reviewers have already raised against those paths.
//
// Three stages, each independently testable:
//   paths  -> which historical pull requests touched anything like this
//   cluster-> which of their comments are the *same* objection said twice
//   rank   -> which objections deserve the reviewer's attention today

import { similarity, tokenize, truncate } from "./text.js";
import {
  classifyComment,
  isResponse,
  extractIntent,
  CATEGORY,
  SEVERITY,
} from "./classify.js";

const CODE_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|go|java|kt|kts|rb|rs|cs|php|swift|scala|sql|sh|yaml|yml|json|tf)$/i;

function ext(p) {
  const m = p.match(CODE_EXT);
  return m ? m[1].toLowerCase() : "";
}

function stripExt(p) {
  return p.replace(CODE_EXT, "");
}

/**
 * How related are two repo paths? Used to pull in precedent from neighbouring files,
 * because an objection raised on `charge.ts` usually applies to `retry.ts`.
 */
export function pathAffinity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const A = a.split("/");
  const B = b.split("/");
  const dirA = A.slice(0, -1).join("/");
  const dirB = B.slice(0, -1).join("/");
  if (dirA && dirA === dirB) return 0.85;

  let shared = 0;
  const maxShared = Math.min(A.length, B.length) - 1;
  while (shared < maxShared && A[shared] === B[shared]) shared += 1;
  if (shared > 0) return Math.min(0.75, 0.3 + 0.2 * shared);

  if (
    stripExt(A[A.length - 1]).toLowerCase() ===
    stripExt(B[B.length - 1]).toLowerCase()
  )
    return 0.5;
  if (ext(a) && ext(a) === ext(b)) return 0.15;
  return 0;
}

/** Best affinity between a PR's touched files and the files about to be reviewed. */
export function prAffinity(pr, changedPaths) {
  let best = 0;
  for (const f of pr.files || []) {
    for (const c of changedPaths) {
      const s = pathAffinity(f, c);
      if (s > best) best = s;
      if (best === 1) return 1;
    }
  }
  return best;
}

const MAX_CENTROID = 48;

/**
 * Greedy agglomerative clustering on token overlap.
 *
 * Comments arrive in chronological order, so a newcomer joins the most similar existing
 * objection and we grow that objection's centroid. The centroid is capped so a long-running
 * objection does not become a bag of everything and swallow unrelated ones.
 */
export function clusterComments(comments, options = {}) {
  const clusters = [];

  for (const comment of comments) {
    const tokens = new Set(comment.tokens);
    let best = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      const sim = similarity(tokens, cluster.centroid, options);
      if (sim.match && sim.jaccard + sim.overlap > bestScore) {
        bestScore = sim.jaccard + sim.overlap;
        best = cluster;
      }
    }

    if (best) {
      best.members.push(comment);
      for (const t of tokens) best.freq.set(t, (best.freq.get(t) || 0) + 1);
      best.centroid = [...best.freq.entries()]
        .sort((x, y) => y[1] - x[1])
        .slice(0, MAX_CENTROID)
        .map(([t]) => t);
    } else {
      const freq = new Map();
      for (const t of tokens) freq.set(t, 1);
      clusters.push({
        centroid: [...tokens].slice(0, MAX_CENTROID),
        freq,
        members: [comment],
      });
    }
  }

  return clusters;
}

const SEVERITY_WEIGHT = {
  [SEVERITY.blocking]: 1.0,
  [SEVERITY.question]: 0.55,
  [SEVERITY.nit]: 0.22,
};

const CHECK_TEMPLATE = {
  [CATEGORY.defect]:
    "Confirm this failure mode cannot occur in your diff: '{term}'.",
  [CATEGORY.clarification]:
    "Answer the question in your PR description before review starts: '{term}'.",
  [CATEGORY.alternative]:
    "If you did not take this route, state why in the description: '{term}'.",
  [CATEGORY.improvement]:
    "Match the convention the reviewer asked for: '{term}'.",
  [CATEGORY.social]: "Optional.",
};

const CHECK_FALLBACK = {
  [CATEGORY.defect]: "Confirm this failure mode is handled in your diff.",
  [CATEGORY.clarification]:
    "Answer this question in your PR description before review starts.",
  [CATEGORY.alternative]:
    "If you did not take this route, say so in the description.",
  [CATEGORY.improvement]: "Match the convention the reviewer asked for.",
  [CATEGORY.social]: "Optional.",
};

function checkFor(category, term) {
  if (!term)
    return CHECK_FALLBACK[category] || "A reviewer raised this before.";
  return (CHECK_TEMPLATE[category] || "A reviewer raised this before.").replace(
    "{term}",
    term,
  );
}

function severityOf(cluster) {
  const order = [SEVERITY.blocking, SEVERITY.question, SEVERITY.nit];
  let worst = SEVERITY.nit;
  for (const m of cluster.members) {
    if (order.indexOf(m.classification.severity) < order.indexOf(worst)) {
      worst = m.classification.severity;
    }
  }
  return worst;
}

function categoryOf(cluster) {
  const counts = new Map();
  for (const m of cluster.members) {
    const c = m.classification.category;
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const CENTRALITY_SAMPLE = 64;

/** The member most lexically central to the cluster: the one a human should read first. */
function representativeOf(cluster) {
  const members = cluster.members;
  if (members.length === 1) return members[0];

  // Centrality against every other member is O(members²), and a cluster grows with every
  // recurrence — so the objection that recurs most, the one worth showing, is the one that
  // makes the scan slow. Measured: 2000 pull requests / 20k comments took 16s with the
  // all-pairs version and 0.4s with this one, on the same corpus.
  //
  // Rank each candidate against an evenly spaced sample instead. Evenly spaced rather than
  // random: the same corpus has to produce the same representative twice, or a finding's
  // identity changes between renders.
  const stride = Math.max(1, Math.ceil(members.length / CENTRALITY_SAMPLE));
  const sample = [];
  for (let i = 0; i < members.length; i += stride) sample.push(members[i]);

  let best = members[0];
  let bestScore = -1;
  for (const m of members) {
    let centrality = 0;
    for (const other of sample) {
      if (other !== m) centrality += similarity(m.tokens, other.tokens).jaccard;
    }
    if (centrality > bestScore) {
      bestScore = centrality;
      best = m;
    }
  }
  return best;
}

const DAY = 86400000;

/**
 * @param {object} input
 * @param {Array} input.prs         normalized pull requests, each with `.files`
 * @param {Array} input.comments    normalized comments, each with `.prId`
 * @param {string[]} input.changedPaths
 * @param {number} input.now        epoch ms
 * @param {number} [input.lookbackDays]
 */
export function buildPrecedent({
  prs,
  comments,
  changedPaths,
  now,
  lookbackDays = 540,
  minCount = 2,
}) {
  const cutoff = now - lookbackDays * DAY;

  const relevantPrs = prs
    .filter((pr) => new Date(pr.updatedOn || pr.createdOn).getTime() >= cutoff)
    .map((pr) => ({ pr, affinity: prAffinity(pr, changedPaths) }))
    .filter((x) => x.affinity > 0);

  const prById = new Map(relevantPrs.map((x) => [x.pr.id, x]));

  const scored = [];
  let noiseDropped = 0;

  for (const comment of comments) {
    const hit = prById.get(comment.prId);
    if (!hit) continue;
    if (comment.deleted) continue;
    if (comment.isPrecedentRecord) continue; // our own write-backs are decisions, not objections

    const classification = classifyComment(comment.text);
    if (classification.category === CATEGORY.noise) {
      noiseDropped += 1;
      continue;
    }

    // A reply is discussion, not an objection. Counting replies as recurrences would let one
    // conversation look like a pattern.
    if (isResponse(comment.text)) {
      noiseDropped += 1;
      continue;
    }

    // An inline comment carries its own file; a thread comment inherits its PR's affinity.
    const pathScore = comment.path
      ? Math.max(...changedPaths.map((cp) => pathAffinity(comment.path, cp)))
      : 0;
    const relevance = comment.path
      ? Math.max(pathScore, hit.affinity * 0.6)
      : hit.affinity * 0.9;

    if (relevance <= 0) continue;

    const tokens = tokenize(comment.text);
    if (tokens.length < 3) {
      noiseDropped += 1;
      continue;
    }

    scored.push({ ...comment, classification, relevance, tokens });
  }

  const clusters = clusterComments(scored);

  const findings = clusters
    .map((cluster) => {
      const severity = severityOf(cluster);
      const category = categoryOf(cluster);
      const rep = representativeOf(cluster);
      const dates = cluster.members
        .map((m) => new Date(m.createdOn).getTime())
        .filter((t) => !Number.isNaN(t));
      const lastSeen = dates.length ? Math.max(...dates) : now;
      const firstSeen = dates.length ? Math.min(...dates) : now;
      const ageDays = Math.max(0, (now - lastSeen) / DAY);
      const relevance = Math.max(...cluster.members.map((m) => m.relevance));

      const recurrence = 1 + Math.log2(cluster.members.length);
      const recency = Math.pow(0.5, ageDays / 365);
      const score =
        SEVERITY_WEIGHT[severity] * recurrence * recency * relevance;

      const term = rep.classification.matched || "";
      const check = checkFor(category, term);
      const prIds = [...new Set(cluster.members.map((m) => m.prId))];

      return {
        severity,
        category,
        // The term the representative comment matched on. Surfaced so the UI can show *why*
        // these comments were clustered together instead of asking the reader to trust it.
        term,
        prCount: prIds.length,
        commentCount: cluster.members.length,
        relevance: Number(relevance.toFixed(2)),
        score: Number(score.toFixed(4)),
        objection: truncate(rep.text, 300),
        check,
        prIds,
        paths: [...new Set(cluster.members.map((m) => m.path).filter(Boolean))],
        firstSeen: new Date(firstSeen).toISOString().slice(0, 10),
        lastSeen: new Date(lastSeen).toISOString().slice(0, 10),
        quotes: cluster.members
          .slice()
          .sort((a, b) => new Date(b.createdOn) - new Date(a.createdOn))
          .slice(0, 3)
          .map((m) => ({
            text: truncate(m.text, 240),
            prId: m.prId,
            on: String(m.createdOn).slice(0, 10),
          })),
      };
    })
    // A single blocking defect is worth surfacing — but only if it is about *this* path.
    // One-off remarks about a neighbouring area belong in that area's panel, not here.
    .filter(
      (f) =>
        f.prCount >= minCount ||
        (f.prCount === 1 &&
          f.severity === SEVERITY.blocking &&
          f.relevance >= 0.7),
    )
    .sort((a, b) => b.score - a.score);

  const contributingPrs = new Set(scored.map((c) => c.prId));

  return {
    findings,
    stats: {
      pullRequestsScanned: prs.length,
      pullRequestsMatched: relevantPrs.length,
      pullRequestsWithReviewHistory: contributingPrs.size,
      commentsScanned: comments.length,
      commentsUsed: scored.length,
      noiseDropped,
      pathsMatched: changedPaths.filter((p) =>
        relevantPrs.some((x) =>
          x.pr.files?.some((f) => pathAffinity(f, p) > 0),
        ),
      ).length,
    },
  };
}

/**
 * When a change states no goal of its own, the nearest prior statement of intent for the same
 * area is still worth surfacing — it is the thing the reviewer will otherwise ask for in the
 * comment thread, four hours from now.
 */
export function mineIntentFromHistory({
  prs,
  comments,
  changedPaths,
  excludePrIds = [],
  now,
  limit = 3,
}) {
  const excluded = new Set(excludePrIds.map(String));
  const byId = new Map(
    comments
      .filter((c) => !c.deleted && !c.isPrecedentRecord)
      .map((c) => [c.id, c]),
  );

  const candidates = prs
    .filter((pr) => !excluded.has(pr.id))
    .map((pr) => ({ pr, affinity: prAffinity(pr, changedPaths) }))
    .filter((x) => x.affinity >= 0.5)
    .sort((a, b) => new Date(b.pr.updatedOn) - new Date(a.pr.updatedOn))
    .slice(0, 40);

  const out = [];
  for (const { pr } of candidates) {
    const thread = comments.filter((c) => c.prId === pr.id && byId.has(c.id));
    const { goal } = extractIntent({
      primary: pr.description,
      thread: thread.map((c) => ({ text: c.text, source: `#${c.prId}` })),
    });
    if (goal.length) {
      out.push({
        text: goal[0].text,
        prId: pr.id,
        on: String(pr.updatedOn).slice(0, 10),
        title: pr.title,
      });
    }
    if (out.length >= limit) break;
  }
  return out;
}
