## Inspiration

Every repository has a memory problem nobody names. A team makes a mistake, a reviewer catches it, the pull request merges, and the objection is buried in a comment on a page nobody opens again. Eight months later a different engineer writes the same code and a different reviewer spends the same hour rediscovering the same objection.

Before reading a diff, a reviewer has a title, a description, a diffstat and CI. Nothing about the review history of the code they are about to approve. Precedent is that missing panel.

## What it does

A reviewer opens a pull request. In the right-hand column, before they have read a line of the diff:

> **DEFECT · raised on 2 pull requests · #2, #1**
> This retry sends a new idempotency key, so a retried charge double-charges the customer. Reuse the key from the original attempt.
> Check: confirm this failure mode cannot occur in your diff: `double-charge`.

That is not a summary and not a guess. It is a citation: the same objection, in the reviewer's own words, from the two earlier pull requests that touched this part of the repository, with the ids to check. A second finding sits under it, and a footer says how much history it read: *4 merged pull requests · 4 review comments · 4 with review history*.

The app has one job: turn a repository's own review history into the objection a reviewer would otherwise rediscover the hard way.

## How we built it

1. **Paths first.** The pull request's changed paths come from Bitbucket's diffstat. Paths, not code: what file does this change touch.
2. **History second.** Closed pull requests in a lookback window are mined for the paths they touched, then narrowed by path affinity — an objection raised on `charge.ts` usually applies to `retry.ts`. Affinity is a small, readable function, not an embedding.
3. **Same objection, twice.** Comments are classified against Bacchelli & Bird's review-comment taxonomy (defect, improvement, clarification, alternative, social) and clustered by lexical similarity, with inflections folded so "charged twice" and "double-charges" are one objection rather than two coincidences.
4. **Rank, then cite.** A finding needs recurrence, severity and recency to reach the panel. Each one carries its pull request ids and a check the author can perform against their own diff.

The panel is a Forge Custom UI module (`bitbucket:repoPullRequestOverviewPanel`) rendering plain DOM from a single resolver call. The same logic backs four Rovo actions, so an agent can ask the same question in chat.

## Why there is no language model in the app

This was a deliberate choice, and it is the part we would defend hardest:

- **A citation tool must be reproducible.** Same repository, same window, same answer. A judge can re-run the panel and get the identical two pull request ids.
- **The taxonomy has to be auditable.** `src/lib/classify.js` is forty lines of regexes a reviewer can read and disagree with. A prompt cannot be audited that way.
- **It ships anywhere.** No API key, no egress, no per-render cost, no latency budget. The app is eligible for *Runs on Atlassian* precisely because it makes no external calls.

## Challenges we ran into

The honest answer: the platform, not the algorithm. A Bitbucket-only workspace is not an Atlassian Cloud site, so there is no site-level admin surface for app distribution. A Forge app's distribution status defaults to *Not sharing*, which means judges cannot install it at all. `@forge/api`'s `route` tag refuses any interpolation containing a slash, so an API prefix cannot be a constant. A Custom UI resolver does not receive `(payload, context)` but a single `{ call, context, contextToken }` object. Bitbucket module contexts carry identifiers only as braced UUIDs, so a single-segment path resolves the repository UUID as a workspace and 404s. Forge serves Custom UI assets as immutable for twenty days, which makes every frontend fix look broken until filenames are content-hashed.

Each cost a deploy cycle. Each is written down in the repository so the next person does not pay for it again.

## Accomplishments that we're proud of

- The panel says something no other surface in Bitbucket says: this exact objection was raised here before, and here is where.
- Verified end to end against a real workspace — four merged pull requests with real diffs and real inline review comments, plus one open pull request to review — not a mocked screenshot.
- Everything except the I/O layer is pure, so the real handlers run in a harness against a stubbed `@forge/api`: 17 assertions across the four actions, the panel resolver and the failure paths.
- Two genuine product defects were found by running against the real corpus and fixed: tense-insensitive clustering, and single-occurrence noise leaking past the recurrence filter.

## What we learned

That the interesting part of an "AI for code review" product is not the model. It is deciding what counts as the same objection twice, and being willing to show the receipt when you claim it.

## What's next

- Make the lookback window and path-affinity radius per-repository settings rather than constants.
- Let a reviewer mark a finding as *not applicable here*, which is the one signal the panel currently cannot learn from — the storage hook exists and is unused.
- Extend the same engine to Confluence page review history, where the identical objection pattern shows up in documentation review.
