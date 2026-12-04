// Atlassian access layer. Everything here is I/O; no business logic, so it can be swapped
// for fixtures in tests.
//
// Permission posture: reads are attempted as the invoking user first. `asApp()` is only used
// as a fallback when the invocation context has no user identity (scheduled / web triggers),
// never to widen what the caller can see.

import api, { route, routeFromAbsolute } from "@forge/api";
import { kvs } from "@forge/kvs";
import { normalizePr, normalizeComment } from "./lib/normalize.js";

// The API prefix must be a literal inside every route template. @forge/api's route tag
// rejects an interpolated value that contains a slash, which is exactly what a `PREFIX`
// constant is — it throws "Disallowing path manipulation attempt" when the route is built.
// @forge/api 8.x no longer re-exports `storage`; the key-value store moved to @forge/kvs,
// where the TTL is an explicit {value, unit} pair rather than {ttlSeconds}.
const INDEX_TTL = { value: 6, unit: "HOURS" };
const DEFAULT_SCAN_LIMIT = 60;
const MAX_SCAN_LIMIT = 150;
const CONCURRENCY = 6;

let lastScope = "user";

async function call(pathBuilder) {
  const attempt = async (asUser) => {
    const client = asUser ? api.asUser() : api.asApp();
    return client.requestBitbucket(pathBuilder());
  };

  let res = await attempt(true);
  if (res.status === 401 || res.status === 403) {
    // No user identity in this invocation context; fall back to the app's own grants.
    res = await attempt(false);
    lastScope = "app";
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Bitbucket ${res.status} ${res.statusText} — ${String(body).slice(0, 240)}`,
    );
  }
  return res.json();
}

/** Map with a concurrency ceiling, preserving input order. */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const i = cursor;
        cursor += 1;
        out[i] = await fn(items[i], i);
      }
    },
  );
  await Promise.all(workers);
  return out;
}

/**
 * `requestBitbucket` needs a workspace *id*, but the action receives whatever the agent
 * extracted. Accept either, prefer the invocation context when it is available.
 */
export function resolveTarget(payload, context) {
  const bb = context?.bitbucket || {};
  const workspace = payload.workspace || bb.workspaceId || bb.workspace;
  const repo = payload.repository || bb.repositoryUuid || bb.repoSlug;

  if (!workspace) {
    throw new Error(
      'No Bitbucket workspace in context. Pass `workspace` (the workspace id from your Bitbucket URL, e.g. "7f3a1c2e-...") to the tool.',
    );
  }
  if (!repo) {
    throw new Error(
      'No repository. Pass `repository` as the repo slug, e.g. "payments-service".',
    );
  }
  return { workspace, repo };
}

/**
 * A Bitbucket UI extension knows its place in the world only as UUIDs: the module context
 * carries the workspace and repository as braced UUIDs, never as the slug pair every other
 * endpoint in this file takes. Bitbucket accepts a braced UUID in either path segment, so
 * one request buys both the slugs and the display name.
 */
export async function resolveRepoIdentity({ workspaceUuid, repositoryUuid }) {
  const braced = (value) => {
    const id = String(value || "").trim();
    if (!id) return "";
    return id.startsWith("{") ? id : `{${id}}`;
  };

  const workspaceId = braced(workspaceUuid);
  const repoId = braced(repositoryUuid);
  if (!workspaceId || !repoId) throw new Error("No repository in context.");

  const repo = await call(
    () =>
      route`/2.0/repositories/${workspaceId}/${repoId}?fields=full_name,slug,workspace.slug,workspace.uuid`,
  );

  const [owner, name] = String(repo.full_name || "").split("/");
  const workspace = repo.workspace?.slug || owner || workspaceId;
  const slug = repo.slug || name || repoId;
  return { workspace, repo: slug, fullName: `${workspace}/${slug}` };
}

async function listMergedPrs({ workspace, repo, since, limit }) {
  const collected = [];
  let next = null;
  let page = 0;

  do {
    const res = await call(() =>
      next
        ? routeFromAbsolute(next)
        : route`/2.0/repositories/${workspace}/${repo}/pullrequests?state=MERGED&sort=-updated_on&pagelen=50&fields=values.id,values.title,values.description,values.state,values.author,values.created_on,values.updated_on,values.links.html,values.source.branch.name,next`,
    );

    for (const raw of res.values || []) {
      const pr = normalizePr(raw);
      if (new Date(pr.updatedOn).getTime() < since) return collected;
      collected.push(pr);
      if (collected.length >= limit) return collected;
    }
    next = res.next || null;
    page += 1;
  } while (next && page < 10);

  return collected;
}

async function prFiles({ workspace, repo, prId }) {
  const res = await call(
    () =>
      route`/2.0/repositories/${workspace}/${repo}/pullrequests/${prId}/diffstat?pagelen=100&fields=values.new.path,values.old.path,next`,
  );
  const files = new Set();
  for (const d of res.values || []) {
    if (d.new?.path) files.add(d.new.path);
    if (d.old?.path) files.add(d.old.path);
  }
  return [...files];
}

async function prComments({ workspace, repo, prId }) {
  const all = [];
  let next = null;
  let page = 0;
  do {
    const res = await call(() =>
      next
        ? routeFromAbsolute(next)
        : route`/2.0/repositories/${workspace}/${repo}/pullrequests/${prId}/comments?pagelen=100&fields=values.id,values.content.raw,values.user,values.created_on,values.inline.path,values.deleted,next`,
    );
    for (const raw of res.values || []) all.push(normalizeComment(raw, prId));
    next = res.next || null;
    page += 1;
  } while (next && page < 5);
  return all;
}

function indexKey(workspace, repo) {
  // Versioned: a cached entry is only valid for the shape this code writes.
  return `precedent:pathindex:v2:${workspace}:${repo}`;
}

/**
 * Path -> PR index. The expensive half of the scan (one diffstat request per PR), so it is
 * cached per repository. Without this, a 150-PR lookback would not fit in a function's budget.
 */
async function loadPathIndex({ workspace, repo, prs, refresh }) {
  const key = indexKey(workspace, repo);
  let cached = null;
  try {
    cached = await kvs.get(key);
  } catch {
    cached = null;
  }

  const known = new Set((cached?.entries || []).map((e) => e.id));
  const missing = refresh ? prs : prs.filter((pr) => !known.has(pr.id));

  let fetched = [];
  if (missing.length) {
    fetched = await mapLimit(missing, CONCURRENCY, async (pr) => ({
      id: pr.id,
      files: await prFiles({ workspace, repo, prId: pr.id }).catch(() => []),
      updatedOn: pr.updatedOn,
    }));
  }

  const merged = new Map((cached?.entries || []).map((e) => [e.id, e]));
  for (const entry of fetched) merged.set(entry.id, entry);

  const entries = [...merged.values()];
  try {
    await kvs.set(key, { entries, at: Date.now() }, { ttl: INDEX_TTL });
  } catch {
    // KV is an optimisation, not a requirement.
  }

  return new Map(entries.map((e) => [e.id, e.files]));
}

/**
 * Full corpus fetch: merged PRs in the lookback window, their touched files, and their
 * review comments. Returns normalized data ready for buildPrecedent().
 */
export async function fetchCorpus({
  workspace,
  repo,
  lookbackDays = 540,
  scanLimit = DEFAULT_SCAN_LIMIT,
  refresh = false,
}) {
  const limit = Math.max(
    1,
    Math.min(Number(scanLimit) || DEFAULT_SCAN_LIMIT, MAX_SCAN_LIMIT),
  );
  const since = Date.now() - lookbackDays * 86400000;

  const prs = await listMergedPrs({ workspace, repo, since, limit });
  if (!prs.length) return { prs: [], comments: [], scope: lastScope };

  const filesById = await loadPathIndex({ workspace, repo, prs, refresh });
  for (const pr of prs) pr.files = filesById.get(pr.id) || [];

  const commentLists = await mapLimit(prs, CONCURRENCY, async (pr) => {
    try {
      return await prComments({ workspace, repo, prId: pr.id });
    } catch {
      return [];
    }
  });

  return { prs, comments: commentLists.flat(), scope: lastScope };
}

/** Single PR with its comments — used by the intent trace. */
export async function fetchPullRequest({ workspace, repo, prId }) {
  const raw = await call(
    () => route`/2.0/repositories/${workspace}/${repo}/pullrequests/${prId}`,
  );
  const pr = normalizePr(raw);
  pr.files = await prFiles({ workspace, repo, prId }).catch(() => []);
  const comments = await prComments({ workspace, repo, prId }).catch(() => []);
  return { pr, comments };
}

/** Newest merged PRs, used when the caller has no PR id. */
export async function findPullRequestsForIssue({
  workspace,
  repo,
  issueKey,
  limit = 20,
}) {
  const res = await call(
    () =>
      route`/2.0/repositories/${workspace}/${repo}/pullrequests?state=MERGED&sort=-updated_on&pagelen=${limit}&fields=values.id,values.title,values.description,values.state,values.author,values.created_on,values.updated_on,values.links.html,values.source.branch.name`,
  );
  return (res.values || [])
    .map(normalizePr)
    .filter((pr) => !issueKey || pr.issueKeys.includes(issueKey));
}

/**
 * Write-back. A settled decision becomes a PR comment, tagged so the miner treats it as a
 * decision record rather than as one more objection to cluster.
 */
export async function postDecisionRecord({ workspace, repo, prId, body }) {
  const payload = JSON.stringify({
    content: { raw: `<!-- precedent:decision -->\n${body}` },
  });
  const res = await api
    .asUser()
    .requestBitbucket(
      route`/2.0/repositories/${workspace}/${repo}/pullrequests/${prId}/comments`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: payload,
      },
    );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Could not post decision record: ${res.status} ${String(text).slice(0, 200)}`,
    );
  }
  const created = await res.json();
  return {
    commentId: String(created.id),
    url: created.links?.html?.href || "",
  };
}
