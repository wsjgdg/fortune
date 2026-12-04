# Devpost submission — Precedent

Category: **Apps for Software Teams**. Bonus: **none**.

## Tagline

Your reviewers keep raising the same objections. Precedent shows them before they read the diff.

## What it does

A reviewer opens a pull request. In the right-hand column, before they have read a line of the
diff, a panel says:

> **DEFECT · raised on 2 pull requests · #2, #1**
> This retry sends a new idempotency key, so a retried charge double-charges the customer. Reuse
> the key from the original attempt.
> Check: confirm this failure mode cannot occur in your diff: `double-charge`.

That is not a summary and not a guess. It is a citation: the same objection, in the reviewer's own
words, from the two earlier pull requests that touched this part of the repository. Every claim
carries the pull request ids it came from.

The app has one job: turn a repository's own review history into the objection a reviewer would
otherwise rediscover the hard way.

## How it works

1. **Paths first.** The pull request's changed paths are read from Bitbucket's diffstat. Paths, not
   code: what file does this change touch.
2. **History second.** Closed pull requests in a lookback window are mined for the paths they
   touched, then narrowed by path affinity — an objection raised on `charge.ts` usually applies to
   `retry.ts`. Affinity is a small, readable function, not an embedding.
3. **Same objection, twice.** Comments on those pull requests are classified (Bacchelli & Bird's
   taxonomy: defect, improvement, clarification, alternative, social) and clustered by lexical
   similarity, with inflections folded so "charged twice" and "double-charges" are one objection
   rather than two coincidences.
4. **Rank, then cite.** A finding needs recurrence, severity and recency to reach the panel. Each
   one carries its pull request ids and a check the author can perform against their own diff.

The panel is a Forge Custom UI module (`bitbucket:repoPullRequestOverviewPanel`) rendering plain
DOM from one resolver call. The same logic backs four Rovo actions, so an agent can ask the same
question in chat.

## Why there is no language model in the app

This is a deliberate choice, argued in `DESIGN.md` §6:

- **A citation tool must be reproducible.** Same repository, same window, same answer. A judge can
  re-run the panel and get the identical two pull request ids.
- **The taxonomy has to be auditable.** `src/lib/classify.js` is forty lines of regexes a reviewer
  can read and disagree with. A prompt cannot be audited that way.
- **It ships anywhere.** No API key, no egress, no per-render cost, no latency budget. The app is
  eligible for *Runs on Atlassian* precisely because it makes no external calls.

## Built with

Atlassian Forge · Bitbucket REST 2.0 via `requestBitbucket` · Forge Custom UI (`@forge/bridge`) ·
Forge key-value storage · esbuild · Node's test runner (no framework).

## How it was verified

Everything except `src/source.js` — the I/O layer — is pure, so the real handlers run in a harness
against a stubbed `@forge/api`: 17 assertions covering the four actions, the panel resolver and the
failure paths (missing repository, empty history, no user identity). The panel itself was verified
against a real Bitbucket workspace with a seeded history: four merged pull requests, each with a
real diff and inline review comments, plus one open pull request to review.

## Try it

1. You need to be an admin of a Bitbucket site.
2. Open the installation link, pick the site, approve the scopes.
3. Open any pull request in a repository that has some merged pull requests with review comments.
   The **Precedent** panel is in the right-hand column.

The app reads pull request metadata, changed paths and comments; it stores only a six-hour cache of
pull request id → changed paths, and writes nothing unless a reviewer explicitly records a decision.

## What was hard

The honest answer: the platform, not the algorithm. A Bitbucket-only workspace is not an Atlassian
Cloud site, so there is no site-level admin surface for app distribution; a Forge app's
distribution status defaults to *Not sharing*, which means judges cannot install it at all;
`@forge/api`'s `route` tag refuses any interpolation containing a slash, so an API prefix cannot be
a constant; a Custom UI resolver does not receive `(payload, context)` but a single
`{ call, context, contextToken }` object; Bitbucket module contexts carry identifiers only as
braced UUIDs, so a single-segment path resolves the repository UUID as a workspace and 404s; and
Forge serves Custom UI assets as immutable for twenty days, which makes every frontend fix look
broken until the filenames are content-hashed. Each of these cost a deploy cycle and each is
written down in `SUBMISSION.md` so the next person does not pay for it again.
