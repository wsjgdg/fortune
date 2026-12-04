## Try it in two minutes

**[Install Precedent →](https://developer.atlassian.com/console/install/bfc8bf38-cc18-42df-b7f8-fbf07641a58b?signature=AYABeAHakyDYJqNq6U4T7WIbUI0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMVOre7quEUGxkLUoNxNgT%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKDL3uQZGLSIVKQ6vgclwrEotIbILDnMepuKAuF7l8Dy%2BsBMLRInhCUQAG4uivQ9Fr%2FQlCm4eVIFjjaFaslN4RMqdo%3D&product=bitbucket)**

The app is shared with anyone and installs on any Bitbucket Cloud site. Then open a pull request in a repository that has merged pull requests with review comments: the panel sits in the right-hand column, above the activity feed, before the diff. On the demo workspace used in the video it reads:

> **DEFECT · raised on 2 pull requests · #2, #1**

Four things to try, in order:

1. **Click `#2` or `#1`.** They are links to the pull requests the objection came from.
2. **Click the finding.** The evidence expands in place: the original comments, each with its own link and date, plus the term the clustering matched on — so "these are the same objection" is checkable rather than asserted.
3. **Click *Not applicable here*, then reload.** The finding drops out of the list and reappears under "1 finding you marked not applicable", with an undo. Suppressed is never the same as missed.
4. **Watch it while it works.** On a cold scan the panel shows a skeleton and a live seconds counter, so a slow repository reads as slow rather than as broken.

No language model runs, nothing leaves Atlassian, and the app makes no external calls — which is why it is eligible for **Runs on Atlassian**.

Two honest notes about reproducing the screenshots: the demo repository behind them (`precedent-demo/payments-service`) is private, so the cited pull requests are not publicly readable — the video walks through them frame by frame. And `npm test` in the repository runs with no install step, but `npm run preview`, which renders the panel from a captured payload without deploying, needs `npm install` first.

## Inspiration

Every repository has a memory problem nobody names. A team makes a mistake, a reviewer catches it, the pull request merges, and the objection is buried in a comment on a page nobody opens again. Eight months later a different engineer writes the same code and a different reviewer spends the same hour rediscovering the same objection.

Before reading a diff, a reviewer has a title, a description, a diffstat and CI. Nothing about the review history of the code they are about to approve. Precedent is that missing panel.

## What it does

A reviewer opens a pull request. In the right-hand column, before they have read a line of the diff:

> **DEFECT · raised on 2 pull requests · #2, #1**
> This retry sends a new idempotency key, so a retried charge double-charges the customer. Reuse the key from the original attempt.
> Check: confirm this failure mode cannot occur in your diff: `double-charge`.
> **+ The 2 comments** — *Shared term: “double-charge”*

That is not a summary and not a guess. It is a citation, and every part of it is checkable from the panel itself:

- **The ids are links.** `#2` and `#1` open the pull requests the objection came from.
- **The evidence expands in place.** One click shows the actual comments, each with its own link and date, plus the term the clustering matched on — so "these are the same objection" is a claim the reader can audit instead of accept.
- **The panel can be told it is wrong.** *Not applicable here* records the verdict; the next render drops that finding and lists it under "1 finding you marked not applicable" with an undo. Suppressed is never the same as missed.
- **It never renders blank.** While the resolver mines the repository the panel shows a skeleton and a live seconds counter, so a slow scan reads as slow rather than as broken.

A footer says how much history it read: *4 merged pull requests · 4 review comments · 4 with review history*.

The app has one job: turn a repository's own review history into the objection a reviewer would otherwise rediscover the hard way.

## How we built it

1. **Paths first.** The pull request's changed paths come from Bitbucket's diffstat. Paths, not code: what file does this change touch.
2. **History second.** Closed pull requests in a lookback window are mined for the paths they touched, then narrowed by path affinity — an objection raised on `charge.ts` usually applies to `retry.ts`. Affinity is a small, readable function, not an embedding.
3. **Same objection, twice.** Comments are classified against Bacchelli & Bird's review-comment taxonomy (defect, improvement, clarification, alternative, social) and clustered by lexical similarity, with inflections folded so "charged twice" and "double-charges" are one objection rather than two coincidences.
4. **Rank, then cite.** A finding needs recurrence, severity and recency to reach the panel. Each one carries its pull request ids, the quotes behind them, and a check the author can perform against their own diff.

The panel is a Forge Custom UI module (`bitbucket:repoPullRequestOverviewPanel`) rendering plain DOM from a single resolver call. The same engine backs four Rovo actions and four MCP tools, so an agent can ask the same question in chat.

**It holds up at size.** `npm run bench` runs the engine over synthetic corpora with eight paraphrase families of objection text, so clustering has real work to do. Engine time is the median of three runs:

- **30 pull requests / 300 comments** — what the panel asks for — **7.5 ms**, 0.4 MB
- **60 / 600** — what the MCP tool asks for — **13.7 ms**
- **150 / 1,500** — the `scanLimit` ceiling — **32.7 ms**, 0.1 MB
- **2,000 / 20,000** — far past anything the app requests — **509 ms**, 0.7 MB

Writing that benchmark found a real defect: 2,000 pull requests took 16.2 s while 1,000 took 0.38 s — quadratic. Picking each cluster's representative comment compared every member against every other member, and the clusters that grow largest are the objections that recur most, so the most valuable finding was the one slowing the scan down. Ranking against a fixed, evenly spaced sample of 64 members made it linear: **16.2 s → 0.51 s on the same corpus, same findings.**

## Why there is no language model in the app

This was a deliberate choice, and it is the part we would defend hardest:

- **A citation tool must be reproducible.** Same repository, same window, same answer. A judge can re-run the panel and get the identical two pull request ids.
- **The taxonomy has to be auditable.** `src/lib/classify.js` is forty lines of regexes a reviewer can read and disagree with. A prompt cannot be audited that way.
- **It ships anywhere.** No API key, no egress, no per-render cost, no latency budget. The app is eligible for *Runs on Atlassian* precisely because it makes no external calls.

## Challenges we ran into

The honest answer: the platform, not the algorithm.

A Bitbucket-only workspace is not an Atlassian Cloud site, so there is no site-level admin surface for app distribution. A Forge app's distribution status defaults to *Not sharing*, which means judges cannot install it at all. `@forge/api`'s `route` tag refuses any interpolation containing a slash, so an API prefix cannot be a constant. A Custom UI resolver does not receive `(payload, context)` but a single `{ call, context, contextToken }` object. Bitbucket module contexts carry identifiers only as braced UUIDs, so a single-segment path resolves the repository UUID as a workspace and 404s.

Two cost more than a deploy cycle, and both are the reason the panel's feedback button is trustworthy now:

- **The button lied.** It called a second function key that the iframe never reached: the UI reported "recorded", the function never ran, nothing was stored. It was only caught because the check drove the deployed app in a real browser and read the function's logs. The write now goes through the module's own resolver — the one function the iframe is known to reach — and the UI asserts the returned *action*, not just `ok`, so a render can never again pass for a stored dismissal.
- **The platform served a four-deploy-old bundle.** Forge serves the Custom UI resource directory with `cache-control: immutable` for twenty days, and the module URL did not change across four deploys, so the site kept serving the first bundle it ever resolved. Renaming the resource key changed the URL and shipped the fix.

## Accomplishments that we're proud of

- The panel says something no other surface in Bitbucket says: this exact objection was raised here before, and here is where — with the receipts one click away.
- Verified end to end against a real workspace — four merged pull requests with real diffs and real inline review comments, plus one open pull request to review — not a mocked screenshot. `video/verify-panel.mjs` drives the deployed app in a real browser and checks 16 things, including the dismiss/restore round trip across a page reload. All 16 pass on production.
- `npm test` is one command from the repository root and needs **no install step**: the harness redirects the two Forge SDK specifiers to a local stand-in, so the real handlers run against a captured payload with nothing but Node. 43 assertions across the four actions, the panel resolver, the feedback write and the failure paths.
- `npm run preview` renders the panel from the same fixture without a deploy, in four states including the skeleton and the empty state — the only way to tell "my fix did not work" from "you are looking at the old bundle".
- Two genuine product defects were found by running against the real corpus and fixed: tense-insensitive clustering, and single-occurrence noise leaking past the recurrence filter.

## What we learned

That the interesting part of an "AI for code review" product is not the model. It is deciding what counts as the same objection twice, and being willing to show the receipt when you claim it. The second thing we learned is about verification: every bug that mattered here was invisible to the unit tests and obvious to a script that opened the deployed app and asked it a question.

## What's next

- Make the lookback window and path-affinity radius per-repository settings rather than constants.
- Feed the dismissals back into ranking, not just into suppression: a team that keeps rejecting one class of objection is telling the engine something about its own thresholds.
- Extend the same engine to Confluence page review history, where the identical objection pattern shows up in documentation review.
