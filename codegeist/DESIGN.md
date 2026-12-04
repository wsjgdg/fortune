# Precedent — a Rovo MCP server that remembers why

> Submission for **Codegeist 2026** · Category: *Apps for Software Teams*
> Bonus track: *Best app with Atlassian MCP* (`rovo:mcp` module)

---

## 1. The problem, stated precisely

Code review is not primarily a defect-detection activity. That is a belief the industry
holds and the research does not support.

Bacchelli & Bird (ICSE 2013) manually classified 570 review comments across four Microsoft
projects:

| What reviewers actually wrote | Share |
|---|---|
| Code improvements (structure, naming, readability) | 29% |
| **Understanding & clarification** — "why is this here?" | 18% |
| Alternative solutions — "why not do X instead?" | 15% |
| **Defect detection** | **14%** |
| Social / interpersonal | 10% |
| Other | 14% |

Their conclusion, in their words: *the hardest part of code review is understanding why a
change was made.* The comment thread is not a bug filter. It is a **context reconstruction
protocol** — the reviewer asking the author to re-supply knowledge that already existed
somewhere in the organisation, just not where the reviewer is looking.

At Google (Sadowski et al., ICSE-SEIP 2018) this happens 20,000 times a day. Median change:
**24 lines**. Median time to first review comment: **4 hours**. 75% of changes are reviewed
by exactly one person. That single reviewer has four hours of latency and 24 lines of diff
to work with — and no mechanism whatsoever to learn what the team decided last time it
touched this file.

And the cost is measurable. McIntosh et al. (ESE 2016) found components with low review
coverage had up to **11× the post-release defects** of well-covered ones. Review
effectiveness collapses when reviewers do not have the background to evaluate a change on
its merits.

**So: the bottleneck is not review throughput. It is review context.**

## 2. Who has it, concretely

A developer opens a pull request. Before they can review honestly, they need three things:

1. **Why does this exist?** — the linked issue, usually a title and two sentences.
2. **What did we already decide about this?** — an RFC in Confluence, an ADR from 14 months
   ago, a thread in last quarter's issue.
3. **What did reviewers object to last time we touched these files?** — this one is the
   killer. It is the highest-signal, cheapest-to-produce data in the organisation, and
   **nobody has ever re-read it.** It sits in closed pull requests that no human opens twice.

Today the reviewer answers all three by asking the author in the comment thread. That is
why 18% of comments are clarification questions and 15% are alternatives the team already
considered and rejected.

## 3. What exists, and why it does not close the gap

Atlassian MCP Server v2 already exposes `getJiraIssue`, `listJiraIssueComments`,
`listJiraIssueChangelogs`, Confluence page read/write, Bitbucket Cloud, `searchAtlassian`,
and `getTeamworkGraphContext`. Every **fetch primitive** a reviewer needs is already there.

That is exactly the point. The primitives are not the problem; **the join is.**

An agent given `getJiraIssue` and `searchConfluence` has to be *told* what to search for. It
does not know that `src/billing/proration.ts` was the subject of a violent design argument in
PR #4821, because PR #4821's diff was deleted from every human's memory eighteen months ago
and there is no index that connects a file path to the objections raised against it.

Precedent is not a wrapper around those APIs. It is the missing join, expressed as four tools.

## 4. The artifact

**Precedent** indexes a team's own closed pull requests and returns, for a given set of
changed paths, the objections their reviewers have raised before — clustered, ranked, and
cited. Plus a traced intent chain from issue to decision doc, and a write-back that closes
the loop.

The deliverable a reviewer sees:

```
PRECEDENT BRIEF · acme/payments-service · 2 path(s) · 15/16 historical PRs carried review history
────────────────────────────────────────────────────────────────────────
1. [BLOCKING · 4 PRs] this needs to be idempotent — without an idempotency
   key a retry will double-charge
   Raised on 4 PRs · 2025-06-18 → 2026-01-23 · #4412, #4601, #4988, #5170
   Files: src/billing/charge.ts, src/billing/retry.ts
   → Confirm this failure mode cannot occur in your diff: 'double-charge'.

2. [QUESTION · 2 PRs] why not extend the existing proration helper? we now
   have two implementations and they disagree
   Raised on 2 PRs · 2026-04-16 → 2026-11-11 · #5301, #5750
   → If you did not take this route, state why in the description.

3. [NIT · 2 PRs] the money math has no rounding at the boundary
   → Match the convention the reviewer asked for.
────────────────────────────────────────────────────────────────────────
INTENT TRACE · #5810 Add retry to charge endpoint
  Goal      : not stated in this change. Nearest prior statement of intent
              for these files:
              "New charge endpoint under /v2 so we can change the error
               contract for retries."
              — #5170 Charge API v2, 2026-01-26
────────────────────────────────────────────────────────────────────────
COVERAGE  why ✗  what ✗  risk ✗  test ✗  rollout ✗
YOUR TEAM'S REVIEW SHAPE (27 comments)
  improvement 33% · defect 26% · clarification 19% · alternative 19%
  38% of review effort here goes to reconstructing context, not to inspecting
  the diff. Bacchelli & Bird measured 33% across four Microsoft projects.
```

The last block is the point of the whole thing. A team that measures its own review
distribution discovers it is spending more on context reconstruction than on the diff — and
that the fix is not a better linter.

## 5. Deriving the tool signatures

Start from what the agent needs to *do*, not from what the APIs expose.

| The agent's job | Needed operation | Tool |
|---|---|---|
| "Before I review this, what will my team object to?" | path → clustered objections | `find-change-precedent` |
| "Why does this change exist?" | PR/issue → goal, decisions, rejected options | `trace-change-intent` |
| "Give me the whole pre-review brief" | both, composed + coverage gap + a read on the team's own review shape | `brief-a-review` |
| "We just settled this — don't lose it" | decision → durable record that later briefs cite | `record-decision` |

Four tools. Three `GET`, one `CREATE`. Nothing that re-exposes a primitive Atlassian already
ships.

### `find-change-precedent`

```
changedPaths  string  required   Comma-separated repo paths, e.g. "src/billing/charge.ts,src/billing/retry.ts"
repository    string  optional   Repo slug. Defaults to the repository in context.
workspace     string  optional   Workspace id. Defaults to the workspace in context.
lookbackDays  integer optional   How far back to mine. Default 540.
scanLimit     integer optional   Closed PRs to read. Default 60, max 150.
```

Returns clustered objections, each with representative quote, how many PRs raised it, dates,
the PR ids, and a one-line check derived from the objection.

### `trace-change-intent`

```
pullRequestId string  optional   e.g. "4821"
issueKey      string  optional   e.g. "PAY-2291" — traces the newest merged PR that mentions it
keywords      string  optional   Fallback when neither id is known
```

Returns `goal`, `decisions[]`, `rejected[]`, `open[]`, each quoted with its source. When the
change states no goal at all, it falls back to the most recent *prior* statement of intent for
the same files — which is the sentence the reviewer would otherwise wait four hours to receive.

### `brief-a-review`

```
changedPaths   string  required
pullRequestId  string  optional
issueKey       string  optional
prDescription  string  optional   If supplied, scored for why/what/risk/test/rollout coverage
```

### `record-decision`

```
pullRequestId string  required   The PR the decision attaches to
title         string  required   One line naming the decision
decision      string  required   One paragraph: what was settled, and why
issueKey      string  optional
```

Writes a comment on the PR, tagged with an HTML marker. The miner treats tagged comments as
**decisions, not objections**, so write-backs never inflate a recurrence count. This is what
makes the tool compound: every review that ends in a decision makes the next review cheaper.

## 5b. The platform constraint that shaped this

The obvious design is one app reading Bitbucket PR history, Jira issues, and Confluence RFCs.
Forge does not currently allow it:

- Multiple-app compatibility supports **Confluence and Jira only**, with exactly one required app.
- `rovo:mcp` tools can access only data in the workspace where the app is installed — so a
  Confluence-installed app cannot read the review comments that motivate this whole tool.

Rather than ship an app that fails a judge's third click, Precedent is a **Bitbucket app**:
that is where the review comments physically live, and the precedent join is the part nobody
else provides. Jira and Confluence context is left where it belongs — with Atlassian's own
MCP server, which already does it well. This is the right division of labour for an MCP server:
be the missing piece, do not re-wrap what exists.

Full three-product joining is possible via the Global Apps EAP, which does support Bitbucket
links. That is the migration path, not the submission.

## 6. Architecture

```
Rovo Studio agent  /  Claude Code  /  Cursor
              │  MCP over https://mcp.atlassian.com/forge/<appId>
              ▼
      rovo:mcp  (Precedent)
              │
      ┌───────┴────────┐
      │  action ×4     │   manifest-declared tools
      └───────┬────────┘
              ▼
      Forge function runtime (nodejs24.x)
              │
   ┌──────────┴──────────────┐
   │  source.js              │  Bitbucket REST: PRs, diffstat, comments; Forge storage path cache
   │  lib/normalize.js       │  REST payload -> records (pure)
   │  lib/text.js            │  tokenize, Jaccard + overlap, sentences
   │  lib/classify.js        │  comment taxonomy + intent sentence markers (pure)
   │  lib/precedent.js       │  path affinity -> cluster -> rank (pure)
   │  lib/brief.js           │  compose + coverage scoring (pure)
   └──────────┬──────────────┘
              ▼
      @forge/api  asUser()  →  respects the caller's own permissions
```

Every module except `source.js` is pure and has no Forge dependency, which is why the engine
can be tested on this machine with `node` alone. `harness/forge-stub.mjs` stands in for
`@forge/api` so the handlers themselves are exercised, not just the library beneath them.

**No LLM inside the app.** Deliberate, for three reasons:

1. *The MCP server should be a tool, not a brain.* The client already has a model. Shipping a
   second one inside the function adds latency, cost, and a failure mode without adding
   capability.
2. *Determinism is a feature for a citation tool.* "This objection was raised on 4 PRs, here
   they are" must be reproducible. A probabilistic clusterer would make the citation a guess.
3. *Zero setup.* A judge can install and call it without provisioning an API key. Classification
   is a lexicon, and the lexicon is auditable in a way a model's output is not.

Cost control: the expensive half of a scan is one `diffstat` request per PR, so the path→PR
index is cached in Forge storage per repository with a 6-hour TTL. Requests are capped at 150
PRs and run 6-wide.

## 7. Non-goals

- Not a linter, not a static analyser. It never reads the diff's semantics; it reads history.
- Does not post review comments on its own, approve, or request changes. `record-decision` writes
  exactly one comment, only when a human asks it to.
- Does not call an external service. No egress, no third-party inference endpoint, no API key.
- Does not replace Atlassian's own MCP server for Jira and Confluence. It returns the issue keys
  it found and tells the agent to look them up there.

## 7b. What is verified, and what is not

Verified on this machine, with `node`, against a captured payload:
the classifier, the path-affinity join, the clustering, the ranking, the brief composer, all
four handlers including failure paths, and the write-back exclusion rule — every assertion in
`harness/run.mjs` and `harness/handlers.mjs` passes.

Not verified: a real `forge deploy` and a live Bitbucket workspace — that needs an interactive
`forge login`, which is the next step, not a claim.

## 8. Demo narrative

1. A repo with 16+ merged PRs. Ask the Rovo agent: *"brief me on this change."*
2. Precedent returns 3 recurring objections, the top one blocking, raised on 4 separate PRs
   with their ids attached.
3. Ask it to trace intent. The change states no goal — so it surfaces the nearest prior
   statement of intent for those exact files, from a PR merged ten months earlier.
4. Ask it to record the decision this review just reached. A tagged comment appears on the PR.
5. Re-run step 1. The decision is now excluded from objections and available as precedent.

## 9. Evidence base

| Claim | Source |
|---|---|
| 14% of review comments find defects; 18% are clarification; 15% alternatives | Bacchelli & Bird, *Expectations, Outcomes, and Challenges of Modern Code Review*, ICSE 2013, pp. 712–721 |
| Median change 24 lines, 4h to first comment, 75% single reviewer, 20k changes/day | Sadowski et al., *Modern Code Review: A Case Study at Google*, ICSE-SEIP 2018 |
| Low review coverage → up to 11× post-release defects | McIntosh et al., *What Reviewers Should Expect from Authors?*, ESE 2016 |
| Review quality degrades sharply past ~200–400 LOC of diff | Cohen, *Best Kept Secrets of Peer Code Review*, 2006 |
