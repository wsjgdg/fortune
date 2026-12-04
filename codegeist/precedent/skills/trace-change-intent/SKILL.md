---
name: trace-change-intent
description: Reconstruct why a change exists — the stated goal, the decisions made, the alternatives that were rejected and the questions still open — quoting the pull request discussion. Use when a diff is hard to understand, when asked why code is the way it is, or before proposing a rewrite of something that looks wrong.
allowed-tools: trace-change-intent
---

# Trace change intent

Recover the reasoning behind a change from the pull request that introduced it, with quotes rather
than paraphrase.

## When to use this

- A diff is not self-explanatory and the description does not explain it.
- Someone asks "why is this like this?" about code that looks wrong.
- You are about to propose replacing something, and want to know whether it was already tried.
- A review comment references an issue key and you need the decision behind it.

## How to call it

Call `trace-change-intent` with **one** locator; they are not combined:

- `pullRequestId` — the pull request number, for example `4821`.
- `issueKey` — a Jira key such as `PAY-2291`; the newest merged pull request that mentions it is
  traced.
- `keywords` — free text, used only when no id is known. The weakest locator: prefer an id.

`repository` and `workspace` default to the context.

## How to read the result

- `intent.goal` — what the change set out to do, in the author's words.
- `intent.decisions` — what was settled, each with its source.
- `intent.rejected` — alternatives that were considered and dropped. **This is the part that saves
  time**: it is the difference between proposing a rejected idea and proposing a new one.
- `intent.open` — questions the discussion left unanswered.
- `pullRequest` — the pull request that was traced, with its state and url.

Every entry carries the quote it came from. Quote the quote when you report back; a reconstruction
without its source is a guess.

## What it cannot do

It reads discussion text, not code. It will not tell you what the code does — use the diff for that.
If the pull request has no discussion, `intent` will be thin, and the honest answer is that the
reasoning was never written down.

## Handling errors

Returns `{ ok: false, error }` on failure, and `ok: true` with a thin or empty `intent` when nothing
was found. Those are different outcomes: report the second as "no recorded reasoning", not as an
error.
