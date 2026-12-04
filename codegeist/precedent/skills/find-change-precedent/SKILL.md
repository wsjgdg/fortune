---
name: find-change-precedent
description: Look up objections reviewers have already raised against the files a change touches, with the pull request ids that prove it. Use before reviewing a change, when asked whether this code has been flagged before, or when a reviewer wants to know what history says about the files in a diff.
allowed-tools: find-change-precedent
---

# Find change precedent

Retrieve the objections this repository has already raised on the files a change touches, so a
reviewer does not rediscover them from scratch.

## When to use this

- A change is about to be reviewed and the reviewer wants the history first.
- Someone asks "has this been flagged before?" about a file or a class of mistake.
- A diff looks risky and you want to know whether the risk has a precedent.

Do not use this to judge code quality in general. It reports what humans already said about these
paths; it does not evaluate the change.

## How to call it

Call `find-change-precedent` with:

Required:

- `changedPaths` — comma-separated repository paths the change touches, for example
  `src/billing/charge.ts,src/billing/retry.ts`. Neighbouring files are included automatically by path
  affinity, so do not pad the list.

Optional:

- `repository`, `workspace` — only needed when the context is ambiguous.
- `lookbackDays` — default 540 (about 18 months). Raise it only when the answer is empty and the
  history is known to be long.
- `scanLimit` — how many closed pull requests to read. Default 60, maximum 150.

## How to read the result

`findings` is an array, most important first. Each finding carries:

- `objection` — the review comment that recurs, quoted from the original reviewer.
- `check` — one line of work the author can perform against their own diff.
- `severity` and `category` — from the review-comment taxonomy (defect, improvement, clarification,
  alternative, social).
- `prCount` and `prIds` — how many pull requests raised it, and which. **Always cite the ids**; a
  finding without its ids is an assertion, not a citation.
- `term` — the term the clustering matched on. Mention it when the user questions whether two
  comments are really the same objection.
- `quotes` — the source comments with dates.

`stats` reports how much history was read (pull requests scanned, comments considered, how many had
review history at all).

## Interpreting an empty result

`findings: []` is a real answer, not a failure: this repository has not raised a recurring objection
on these paths within the window. Say so plainly, and say what window was read (`stats`), rather than
implying the change is safe. A young repository with little review history will legitimately return
nothing.

## Handling errors

The tool returns `{ ok: false, error }` on failure. Report the error; do not retry with a different
path set to manufacture a result. A repository with no review comments is not an error.
