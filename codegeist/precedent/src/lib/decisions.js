// The panel's own memory.
//
// Everything else in this app is read out of Bitbucket. This is the one thing that is written
// back: when a reviewer looks at a finding and says "not applicable here", that verdict has to
// outlive the page load, or the next render repeats an objection the team already dismissed and
// the panel becomes noise.
//
// Stored in Forge app storage, keyed by repository — a dismissal is a judgement about *this*
// code, not a global preference. Entries expire: the code changes, and a judgement about the
// old shape should not silently suppress a real recurrence forever.

import { kvs } from "@forge/kvs";

// @forge/kvs takes a structured TTL, not a number of seconds. Passing a bare number is accepted
// at the call site and produces no expiry, which is the one thing this store must not do.
const TTL = { value: 90, unit: "DAYS" };

function storeKey(workspace, repo) {
  // Versioned like the path index: a cached entry is only valid for the shape this code writes.
  return `precedent:dismissed:v1:${workspace}:${repo}`;
}

/**
 * A finding has no id — it is a cluster, recomputed from the corpus on every render, so the
 * cluster's membership changes as pull requests age out of the lookback window. The signature
 * has to be something the *same* objection produces twice, not something derived from the
 * cluster: category plus the term the clustering matched on is exactly that, because the
 * classifier is deterministic over the same comment text.
 */
export function signatureOf(finding) {
  const category = String(finding.category || "unknown");
  const term = String(finding.term || "")
    .toLowerCase()
    .trim();
  if (term) return `${category}|${term}`;

  // No matched term means the classifier fell back to its shape rules; use the objection's own
  // distinctive words so two different fallback objections do not collide.
  const words = String(finding.objection || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 4)
    .sort()
    .join("-");
  return `${category}|${words}`;
}

export async function readDismissals({ workspace, repo }) {
  try {
    const value = await kvs.get(storeKey(workspace, repo));
    return value?.items && typeof value.items === "object" ? value.items : {};
  } catch {
    // Storage is an optimisation here: losing it costs a repeated finding, not a broken panel.
    return {};
  }
}

export async function writeDismissal({
  workspace,
  repo,
  signature,
  note = "",
  prId = null,
}) {
  const items = await readDismissals({ workspace, repo });
  const record = {
    at: new Date().toISOString().slice(0, 10),
    note: String(note).slice(0, 200),
    prId: prId ? String(prId) : null,
  };
  items[signature] = record;
  await kvs.set(storeKey(workspace, repo), { items }, { ttl: TTL });
  return record;
}

export async function clearDismissal({ workspace, repo, signature }) {
  const items = await readDismissals({ workspace, repo });
  if (!(signature in items)) return false;
  delete items[signature];
  await kvs.set(storeKey(workspace, repo), { items }, { ttl: TTL });
  return true;
}
