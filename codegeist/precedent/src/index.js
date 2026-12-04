// Precedent — MCP tool handlers.
//
// Four tools, derived from what an agent needs to do before it can review a change:
//   1. what will my team object to      -> findChangePrecedent
//   2. why does this change exist       -> traceChangeIntent
//   3. both, composed, plus PR gaps     -> briefAReview
//   4. we just settled something        -> recordDecision
//
// Each returns { summary, ...data }. `summary` is the human-readable block; the rest is
// structured so the agent can cite instead of paraphrase.

import {
  fetchCorpus,
  fetchPullRequest,
  findPullRequestsForIssue,
  postDecisionRecord,
  resolveRepoIdentity,
  resolveTarget,
} from "./source.js";
import { buildPrecedent, mineIntentFromHistory } from "./lib/precedent.js";
import {
  composeBrief,
  composeIntentTrace,
  scoreCoverage,
} from "./lib/brief.js";
import { extractIntent } from "./lib/classify.js";
import {
  clearDismissal,
  readDismissals,
  signatureOf,
  writeDismissal,
} from "./lib/decisions.js";
import { truncate } from "./lib/text.js";

function parsePaths(input) {
  if (!input) return [];
  return String(input)
    .split(/[,\n;]/)
    .map((p) => p.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean)
    .slice(0, 20);
}

function fail(tool, err) {
  return {
    ok: false,
    tool,
    error: err?.message || String(err),
    hint:
      "Check that the workspace id and repository slug are right, and that the app has " +
      "read access to pull requests in that repository.",
  };
}

function scopeNote(scope) {
  return scope === "app"
    ? "Read as the app install, not as you — results may include repositories you cannot open."
    : null;
}

export async function findChangePrecedent(payload = {}, context = {}) {
  try {
    const changedPaths = parsePaths(payload.changedPaths);
    if (!changedPaths.length) {
      throw new Error(
        "changedPaths is required — pass the repo paths the change touches.",
      );
    }

    const target = resolveTarget(payload, context);
    const lookbackDays = Number(payload.lookbackDays) || 540;
    const scanLimit = Number(payload.scanLimit) || 60;

    const corpus = await fetchCorpus({ ...target, lookbackDays, scanLimit });
    const precedent = buildPrecedent({
      prs: corpus.prs,
      comments: corpus.comments,
      changedPaths,
      now: Date.now(),
      lookbackDays,
    });

    const summary = composeBrief({
      precedent,
      subject: {
        repository: `${target.workspace}/${target.repo}`,
        changedPaths,
      },
    });

    return {
      ok: true,
      tool: "find-change-precedent",
      summary,
      subject: {
        repository: `${target.workspace}/${target.repo}`,
        changedPaths,
      },
      findings: precedent.findings,
      stats: precedent.stats,
      notes: [scopeNote(corpus.scope)].filter(Boolean),
    };
  } catch (err) {
    return fail("find-change-precedent", err);
  }
}

export async function traceChangeIntent(payload = {}, context = {}) {
  try {
    const target = resolveTarget(payload, context);
    const prId = payload.pullRequestId
      ? String(payload.pullRequestId).replace(/^#/, "")
      : null;
    const issueKey = payload.issueKey
      ? String(payload.issueKey).toUpperCase()
      : null;
    const keywords = payload.keywords ? String(payload.keywords) : "";

    let pr = null;
    let comments = [];
    let candidates = [];

    if (prId) {
      const fetched = await fetchPullRequest({ ...target, prId });
      pr = fetched.pr;
      comments = fetched.comments;
    } else if (issueKey) {
      candidates = await findPullRequestsForIssue({ ...target, issueKey });
      if (candidates.length) {
        const fetched = await fetchPullRequest({
          ...target,
          prId: candidates[0].id,
        });
        pr = fetched.pr;
        comments = fetched.comments;
      }
    } else if (keywords) {
      candidates = await findPullRequestsForIssue({
        ...target,
        issueKey: null,
        limit: 30,
      });
    } else {
      throw new Error("Pass one of pullRequestId, issueKey, or keywords.");
    }

    const subject = pr
      ? `#${pr.id} ${truncate(pr.title, 70)}`
      : issueKey
        ? `${issueKey} (no merged pull request mentions it)`
        : `keyword search: "${keywords}"`;

    const intent = extractIntent({
      primary: pr?.description || "",
      thread: comments
        .filter((c) => !c.deleted && !c.isPrecedentRecord)
        .map((c) => ({ text: c.text, source: `#${c.prId} ${c.authorName}` })),
    });

    // If this change never says why it exists, surface the last time anyone did for these files.
    if (pr && !intent.goal.length && pr.files.length) {
      const corpus = await fetchCorpus({
        ...target,
        lookbackDays: 540,
        scanLimit: 60,
      }).catch(() => null);
      if (corpus) {
        intent.historical = mineIntentFromHistory({
          prs: corpus.prs,
          comments: corpus.comments,
          changedPaths: pr.files,
          excludePrIds: [pr.id],
          now: Date.now(),
        });
      }
    }

    const summary = composeIntentTrace({ ...intent, subject });

    return {
      ok: true,
      tool: "trace-change-intent",
      summary,
      subject,
      pullRequest: pr
        ? {
            id: pr.id,
            title: pr.title,
            url: pr.url,
            state: pr.state,
            issueKeys: pr.issueKeys,
            files: pr.files.slice(0, 40),
            author: pr.authorName,
          }
        : null,
      candidates: candidates
        .slice(0, 8)
        .map((c) => ({ id: c.id, title: c.title, issueKeys: c.issueKeys })),
      intent,
      nextSteps: pr?.issueKeys?.length
        ? [
            `Open ${pr.issueKeys.join(", ")} in Jira for the requirement itself — that lives outside ` +
              "this repository, so use your Jira tools for it.",
          ]
        : [
            "No issue key appears in the PR title, description, or branch name.",
          ],
    };
  } catch (err) {
    return fail("trace-change-intent", err);
  }
}

export async function briefAReview(payload = {}, context = {}) {
  try {
    const changedPaths = parsePaths(payload.changedPaths);
    if (!changedPaths.length) {
      throw new Error(
        "changedPaths is required — pass the repo paths the change touches.",
      );
    }

    const target = resolveTarget(payload, context);
    const lookbackDays = Number(payload.lookbackDays) || 540;
    const scanLimit = Number(payload.scanLimit) || 60;

    const corpus = await fetchCorpus({ ...target, lookbackDays, scanLimit });
    const precedent = buildPrecedent({
      prs: corpus.prs,
      comments: corpus.comments,
      changedPaths,
      now: Date.now(),
      lookbackDays,
    });

    let intent = null;
    let pullRequest = null;
    const prId = payload.pullRequestId
      ? String(payload.pullRequestId).replace(/^#/, "")
      : null;
    const issueKey = payload.issueKey
      ? String(payload.issueKey).toUpperCase()
      : null;

    if (prId || issueKey) {
      let resolvedId = prId;
      if (!resolvedId) {
        const matches = await findPullRequestsForIssue({
          ...target,
          issueKey,
        }).catch(() => []);
        resolvedId = matches.length ? matches[0].id : null;
      }
      const candidate = resolvedId
        ? await fetchPullRequest({ ...target, prId: resolvedId }).catch(
            () => null,
          )
        : null;

      if (candidate) {
        pullRequest = candidate.pr;
        intent = {
          ...extractIntent({
            primary: candidate.pr.description,
            thread: candidate.comments
              .filter((c) => !c.deleted && !c.isPrecedentRecord)
              .map((c) => ({
                text: c.text,
                source: `#${c.prId} ${c.authorName}`,
              })),
          }),
          subject: `#${candidate.pr.id} ${truncate(candidate.pr.title, 70)}`,
        };
        if (!intent.goal.length) {
          intent.historical = mineIntentFromHistory({
            prs: corpus.prs,
            comments: corpus.comments,
            changedPaths,
            excludePrIds: [candidate.pr.id],
            now: Date.now(),
          });
        }
      }
    }

    const coverage = scoreCoverage(
      payload.prDescription || pullRequest?.description || "",
    );

    const usedComments = corpus.comments.filter(
      (c) => !c.deleted && !c.isPrecedentRecord,
    );
    const summary = composeBrief({
      precedent,
      intent,
      coverage,
      subject: {
        repository: `${target.workspace}/${target.repo}`,
        changedPaths,
      },
      usedComments,
    });

    return {
      ok: true,
      tool: "brief-a-review",
      summary,
      subject: {
        repository: `${target.workspace}/${target.repo}`,
        changedPaths,
      },
      findings: precedent.findings,
      intent,
      coverage,
      pullRequest: pullRequest
        ? {
            id: pullRequest.id,
            url: pullRequest.url,
            issueKeys: pullRequest.issueKeys,
          }
        : null,
      stats: precedent.stats,
      notes: [scopeNote(corpus.scope)].filter(Boolean),
    };
  } catch (err) {
    return fail("brief-a-review", err);
  }
}

/**
 * Resolver behind the pull request panel. The UI extension knows only a repository uuid and a
 * pull request id, so this resolves the workspace, reads the change's own paths, and mines the
 * repository for objections already raised against them.
 *
 * Scanned fewer pull requests than the MCP tool does: a UI render has to finish inside the
 * function budget, while an agent conversation can afford to wait.
 */
export async function prPanel(request = {}) {
  try {
    // Forge hands a Custom UI resolver one object: `{ call, context, contextToken }`, where
    // `call` is what the iframe passed to invoke() and `context` is the platform context for
    // the module. A Bitbucket module context carries identifiers only as UUIDs.
    const payload = request?.call?.payload ?? request?.payload ?? request ?? {};
    const context = request?.context ?? {};
    const ext = context.extension ?? {};
    const workspaceUuid = context.workspaceId;
    const repositoryUuid = payload.repositoryUuid || ext.repository?.uuid;
    const pullRequestId = payload.pullRequestId || ext.pullRequest?.id;
    if (!repositoryUuid) throw new Error("No repository in context.");

    const identity = await resolveRepoIdentity({
      workspaceUuid,
      repositoryUuid,
    });

    // The panel's write path lives here rather than behind a second function key. It was behind
    // one, and the iframe never reached it: the button reported success, the function never ran,
    // and nothing was stored. One resolver the module is known to reach, two operations.
    if (payload.action === "dismiss" || payload.action === "restore") {
      return await applyFeedback({
        target: { workspace: identity.workspace, repo: identity.repo },
        payload,
      });
    }

    const prId = pullRequestId ? String(pullRequestId) : null;
    if (!prId) throw new Error("No pull request in context.");

    const target = { workspace: identity.workspace, repo: identity.repo };
    const { pr } = await fetchPullRequest({ ...target, prId });
    const changedPaths = pr.files.slice(0, 20);

    const scanLimit = Number(payload.scanLimit) || 30;
    const corpus = await fetchCorpus({
      ...target,
      lookbackDays: 540,
      scanLimit,
    });
    const precedent = buildPrecedent({
      prs: corpus.prs,
      comments: corpus.comments,
      changedPaths,
      now: Date.now(),
      lookbackDays: 540,
    });

    const intent = extractIntent({
      primary: pr.description || "",
      thread: [],
    });

    // Split the findings the panel shows from the ones this repository already dismissed.
    // Dismissed ones are not deleted: the panel reports them, because a hidden finding the
    // reader cannot see is indistinguishable from a finding the engine missed.
    const dismissals = await readDismissals(target);
    console.log(
      `[prPanel] ${identity.fullName} dismissals=${Object.keys(dismissals).join(",") || "(none)"}`,
    );
    const visible = [];
    const dismissed = [];
    for (const finding of precedent.findings) {
      const signature = signatureOf(finding);
      const record = dismissals[signature];
      const mapped = {
        category: finding.category,
        severity: finding.severity,
        objection: finding.objection,
        check: finding.check,
        term: finding.term,
        signature,
        prCount: finding.prCount,
        commentCount: finding.commentCount,
        firstSeen: finding.firstSeen,
        lastSeen: finding.lastSeen,
        prIds: finding.prIds.slice(0, 4),
        paths: finding.paths.slice(0, 3),
        quotes: finding.quotes.slice(0, 2),
      };
      if (record) dismissed.push({ ...mapped, dismissedOn: record.at });
      else visible.push(mapped);
    }

    return {
      ok: true,
      repository: identity.fullName,
      // Every cited PR is in this repository, so the panel can link straight to it. Returned
      // as a base rather than a built URL per finding: the UI also links the individual quotes,
      // and it already has the ids.
      prUrlBase: `https://bitbucket.org/${identity.fullName}/pull-requests/`,
      pullRequest: { id: pr.id, title: truncate(pr.title, 90), url: pr.url },
      changedPaths,
      findings: visible.slice(0, 5),
      dismissed: dismissed.slice(0, 3),
      stats: precedent.stats,
      intent: {
        goal: intent.goal.slice(0, 1),
        openQuestions: intent.open.slice(0, 2),
      },
    };
  } catch (err) {
    console.error("[prPanel]", err?.stack || String(err));
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * The write itself, shared by the panel resolver and the standalone function key.
 *
 * Deliberately not the same thing as recordDecision: that one posts a comment into the pull
 * request, which is a statement to the team. This is a note to the tool about the tool, so it
 * stays in app storage.
 */
async function applyFeedback({ target, payload }) {
  if (!payload.signature) throw new Error("signature is required.");
  console.log(
    `[feedback] ${target.workspace}/${target.repo} ${payload.action || "dismiss"} ${payload.signature}`,
  );

  if (payload.action === "restore") {
    const cleared = await clearDismissal({
      ...target,
      signature: payload.signature,
    });
    return { ok: true, action: "restore", cleared };
  }

  const record = await writeDismissal({
    ...target,
    signature: payload.signature,
    note: payload.note,
    prId: payload.pullRequestId,
  });
  return { ok: true, action: "dismiss", record };
}

/** Same write, reachable as a function key for anything that is not the panel iframe. */
export async function recordPanelFeedback(request = {}) {
  try {
    const payload = request?.call?.payload ?? request?.payload ?? request ?? {};
    const context = request?.context ?? {};
    const repositoryUuid =
      payload.repositoryUuid || context.extension?.repository?.uuid;
    if (!repositoryUuid) throw new Error("No repository in context.");

    const identity = await resolveRepoIdentity({
      workspaceUuid: context.workspaceId,
      repositoryUuid,
    });
    return await applyFeedback({
      target: { workspace: identity.workspace, repo: identity.repo },
      payload,
    });
  } catch (err) {
    console.error("[recordPanelFeedback]", err?.stack || String(err));
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function recordDecision(payload = {}, context = {}) {
  try {
    const title = String(payload.title || "").trim();
    const decision = String(payload.decision || "").trim();
    if (!title || !decision)
      throw new Error("title and decision are both required.");

    const target = resolveTarget(payload, context);
    const prId = payload.pullRequestId
      ? String(payload.pullRequestId).replace(/^#/, "")
      : null;
    if (!prId) {
      throw new Error(
        "pullRequestId is required — a decision record has to attach to the change it settled.",
      );
    }

    const body = [
      `**Decision: ${title}**`,
      "",
      decision,
      "",
      payload.issueKey
        ? `Refs ${String(payload.issueKey).toUpperCase()}`
        : null,
      `Recorded ${new Date().toISOString().slice(0, 10)} · this comment is indexed as precedent,`,
      "so the next change touching these files will see it.",
    ]
      .filter((line) => line !== null)
      .join("\n");

    const created = await postDecisionRecord({ ...target, prId, body });

    return {
      ok: true,
      tool: "record-decision",
      summary:
        `Recorded "${title}" on PR #${prId}.\n` +
        `It is now part of the precedent set for this area — the next brief will cite it.` +
        (created.url ? `\n${created.url}` : ""),
      commentId: created.commentId,
      url: created.url,
    };
  } catch (err) {
    return fail("record-decision", err);
  }
}
