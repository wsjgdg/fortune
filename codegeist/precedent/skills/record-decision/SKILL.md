---
name: record-decision
description: Write a settled review decision back onto its pull request, tagged so later briefs cite it as precedent instead of clustering it as another objection. Use when a review discussion reaches a conclusion that the next person will need, or when a recurring objection has been resolved and should stop reappearing.
allowed-tools: record-decision
---

# Record decision

Turn a conclusion reached in review into something the next reviewer is given, instead of something
they rediscover.

## When to use this

- A review discussion settles a question that will come up again.
- A recurring objection has been answered — the answer should be cited, not re-argued.
- A reviewer explicitly says "we decided X, and we will need this again".

Do **not** use it to record a passing opinion. This writes to the pull request and later briefs will
cite it as settled.

## How to call it

Call `record-decision` with:

Required:

- `title` — one line naming the decision, for example "Proration is computed server-side only".
- `decision` — one paragraph stating what was settled and why. Write it for the person who finds this
  in eight months, not for the person in the thread.
- `pullRequestId` — the pull request the decision attaches to.

Optional: `issueKey`, `repository`, `workspace`.

## What makes a good decision record

- **State the rule, not the incident.** "Proration is server-side only" beats "we fixed the proration
  bug in #4821".
- **Say why**, in one clause. The reason is what lets a future reader tell whether the decision still
  applies.
- **Name the alternative that was rejected**, if one was. That is the part that stops the same
  discussion happening again.

## After writing

Report the pull request it was attached to, and confirm the write. A decision record that silently
failed to write is worse than none, because the next reviewer will assume it exists — so check the
tool's response rather than assuming success.

## Handling errors

Returns `{ ok: false, error }` when the write fails — for example when the pull request cannot be
resolved or the app lacks write scope. Report the failure; do not retry by writing to a different pull
request.
