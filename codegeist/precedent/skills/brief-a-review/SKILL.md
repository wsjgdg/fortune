---
name: brief-a-review
description: Produce a complete pre-review brief for a change in one call — recurring objections on the touched paths, the traced intent of the linked pull request or issue, and a check of whether the description actually explains the change. Use this first whenever asked to review a change or to prepare someone for a review.
allowed-tools: brief-a-review
---

# Brief a review

The composite tool. Call this first when the task is "review this change", then drill in with the
other tools only where it points.

## When to use this

- Someone asks you to review a pull request or a diff.
- Someone is about to review and wants to know what to look for.
- A change is being opened and the author wants it to survive review.

## How to call it

Call `brief-a-review` with:

Required:

- `changedPaths` — comma-separated paths the change touches.

Optional:

- `pullRequestId` — when the pull request already exists. Enables the intent trace and the
  description coverage score.
- `issueKey` — a Jira key, used when there is no pull request yet.
- `prDescription` — the draft description to score. If omitted, the existing description is used.
- `repository`, `workspace`, `lookbackDays`, `scanLimit` — as in `find-change-precedent`.

## How to read the result

Three parts, and they answer different questions:

- `findings` — what this repository has objected to before on these paths. Same shape as
  `find-change-precedent`. Cite `prIds` for every finding you repeat.
- `intent` — why the change exists, with quotes. Use `intent.rejected` before suggesting a redesign.
- `coverage` — whether the description explains the change: which of the touched paths are mentioned,
  and what is missing. A low score is not a defect in the code; it is a gap in the description.

## How to report it back

Lead with the highest-severity finding and its pull request ids. Then the intent in one or two
sentences. Then the coverage gap, as a concrete thing to add to the description.

Do not summarise all three sections at equal length — the reviewer needs the objection first.

## Boundaries

It does not read the diff for correctness. It reports what history and discussion say. If `findings`
is empty, say the repository has no precedent on these paths rather than implying the change is safe,
and say which window was read.

## Handling errors

`{ ok: false, error }` means the call failed — report it. A partial result (`coverage` present but no
`intent`) means no pull request was resolved; say which locator you supplied so the caller can fix it.
