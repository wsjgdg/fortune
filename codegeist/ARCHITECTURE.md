# Architecture

Precedent reads a repository's own review history and tells a reviewer, before they start, what
their team has already objected to on the files this change touches.

Everything below is the implementation as it ships. Nothing here is a plan.

## The join this app exists to make

```
changed file paths
      │
      ▼
which merged pull requests touched anything like these paths   ← diffstat, cached
      │
      ▼
which of their review comments are the *same* objection said twice   ← token clustering
      │
      ▼
which objections deserve attention today   ← severity × recurrence × recency × relevance
      │
      ├──► MCP tool result (an agent cites it)
      ├──► Rovo action (a workflow calls it)
      └──► pull request panel (a human clicks the citation)
```

The interesting part is the middle arrow. A single comment is an anecdote; the value is only
there when the same objection has been raised three times by three people, because that is what
a reviewer cannot get from the diff and cannot get from search.

## Files

| Path | Responsibility |
| --- | --- |
| `precedent/src/source.js` | Everything that touches Bitbucket. Pagination, field selection, the path index, the decision write-back. No scoring lives here. |
| `precedent/src/lib/normalize.js` | Raw API payload → the flat shape the engine consumes. Isolates every field name the API might change. |
| `precedent/src/lib/text.js` | Tokenizer, stopwords, similarity, sentence split. No dependencies, so it is unit-testable on its own. |
| `precedent/src/lib/classify.js` | Comment → category (defect / clarification / alternative / improvement / social / noise), severity, and the term that matched. Rule-based, deterministic. |
| `precedent/src/lib/precedent.js` | The engine: path affinity, clustering, ranking. Produces findings with quotes and cited PR ids. |
| `precedent/src/lib/brief.js` | Findings → the prose block an agent reads. Also the coverage score and the intent trace formatting. |
| `precedent/src/lib/decisions.js` | The panel's own memory: findings a reviewer marked not applicable, in Forge app storage. |
| `precedent/src/index.js` | The handlers. Four MCP tools, the panel resolver, and the panel's feedback write. |
| `precedent/src/ui/app.js` | The panel. Plain DOM, no framework — if the iframe loads, the panel renders. |
| `precedent/src/static/` | What Forge serves. Asset names carry a content hash; see `build.mjs`. |
| `precedent/manifest.yml` | Module, function, and scope declarations. |
| `harness/` | Runs the real handlers against a captured Bitbucket payload, with no deploy. |
| `harness/preview.mjs` | Renders the panel from the fixture without a deploy. `?state=` takes `skeleton`, `empty`, `dismissed`. |
| `harness/bench.mjs` | Synthetic corpora from 30 to 2,000 pull requests; measures the engine and the panel's request count. |

## The engine, stage by stage

**1. Path affinity** (`pathAffinity`, `precedent.js`). Same path → 1. Same directory → 0.85.
Shared leading segments → 0.3 + 0.2 per segment, capped at 0.75. Same basename in a different
directory → 0.5. Same extension → 0.15. An objection raised on `charge.ts` is usually about
`retry.ts` too; exact-path matching would miss almost all of it.

**2. Comment admission.** A comment enters the corpus only if it survives four filters:
deleted, written by this app (`isPrecedentRecord`), classified as noise, or detected as a reply.
The reply filter matters most: counting replies as recurrences would let one conversation look
like a pattern.

**3. Clustering** (`clusterComments`). Greedy agglomerative on token sets, in chronological
order. Two comments match when Jaccard ≥ 0.30 **or** overlap ≥ 0.60 with at least 3 shared
terms — two unrelated short comments can share three words by accident, so the shared-term floor
is not optional. The centroid is capped at 48 terms: without the cap a long-running objection
becomes a bag of everything and swallows unrelated ones.

**4. Ranking.** `severity weight × (1 + log₂ members) × 0.5^(age/365) × relevance`. Logarithmic
recurrence, not linear: the difference between 2 and 8 occurrences is not 4× the signal.

**5. Admission to the panel.** A finding is shown when it recurs across ≥ 2 pull requests, or
when it is a single *blocking* defect on a path with relevance ≥ 0.7. One-off remarks about a
neighbouring area belong in that area's panel.

## What is cached, and why

The expensive half of a scan is one diffstat request per pull request. `loadPathIndex` keeps
`id → files` in Forge app storage per repository, six-hour TTL, and only fetches the PRs it has
not seen. Without it a 150-PR lookback does not fit in a function's budget.

The panel and the MCP tool scan different amounts on purpose: the panel asks for 30 pull
requests because a UI render has to finish inside the function timeout; the MCP tool asks for 60
because an agent conversation can wait. Both numbers are the caller's, not the engine's.

## Two surfaces, one engine

`prPanel` and `findChangePrecedent` both call `fetchCorpus` then `buildPrecedent`. The panel adds
what a UI needs and an agent does not: a pull request URL base for citations, per-finding
signatures for the feedback loop, and a slice of five findings so the panel stays readable.

The panel's one write path is `recordPanelFeedback`. A dismissal is stored per repository with a
90-day TTL, keyed by `category|matched-term` — a finding has no id, because it is a cluster
recomputed on every render, so the signature has to be something the *same* objection produces
twice. Dismissed findings are not deleted; the panel lists them with an undo, because a
suppressed finding the reader cannot see is indistinguishable from a finding the engine missed.

## Verification

```
npm test        # from the repository root
```

No install step: the harness redirects the two Forge SDK specifiers (`@forge/api`, `@forge/kvs`)
to a local stand-in, so the real handler code runs against a captured payload with nothing but
Node. The suite runs the engine over the fixture, then runs all six handlers end to end,
including a dismiss/restore round trip through app storage, and fails the process on any
regression.

```
npm run preview # from the repository root
```

Renders the panel from the same fixture into `codegeist/harness/preview/index.html`. `?state=`
takes `skeleton`, `empty`, and `dismissed`, so all four visual states can be checked without a
deploy. This exists because Forge serves UI assets with `cache-control: immutable`: without a
local render, "my fix did not work" and "you are looking at the old bundle" look identical.

## Performance

```
npm run bench   # from the repository root
```

Synthetic corpora, 10 review comments per pull request, objection text drawn from eight
paraphrase families so clustering has to do real work. Median of three runs, Node 22 on a
Windows laptop, `buildPrecedent` only:

| PRs | comments | median | findings | comments used | heap Δ |
| --- | --- | --- | --- | --- | --- |
| 30 | 300 | 7.5 ms | 12 | 177 | 0.4 MB |
| 60 | 600 | 13.7 ms | 12 | 365 | 0.0 MB |
| 150 | 1,500 | 32.7 ms | 12 | 907 | 0.1 MB |
| 500 | 5,000 | 122 ms | 12 | 3,110 | 0.2 MB |
| 2,000 | 20,000 | 509 ms | 12 | 12,464 | 0.7 MB |

The first three rows are the sizes the app actually produces: the panel asks for 30 pull
requests, the MCP tool for 60, and `scanLimit` is capped at 150. The last two exist to show the
curve stays linear past the cap.

The panel's own cost, measured end to end through the stub: **37 requests cold, 21 warm** on a
16-pull-request repository, because the path index turns one diffstat per pull request into one
request for the whole repository on the second open.

**One finding from writing this benchmark.** The first run took 16.2 s at 2,000 pull requests
and 0.38 s at 1,000 — quadratic. The cause was `representativeOf`, which scored each cluster
member against every other member to find the one a human should read first. The clusters that
grow largest are the objections that recur most, so the most valuable finding was the one
slowing the scan down. Ranking each candidate against a fixed, evenly spaced sample of 64
members made it linear: **16.2 s → 0.51 s on the same corpus**, with the same findings. Evenly
spaced rather than random, because the same corpus has to produce the same representative twice.

## Deliberate non-goals

**No language model in the app.** The output has to be the same tomorrow as it is today, and a
reviewer has to be able to ask "why was this clustered with that" and get an answer that is a
function of the input. Classification is rules, clustering is token overlap, ranking is
arithmetic. Every number in the panel can be recomputed by hand.

**No cross-repository mining.** The corpus is one repository, because that is where a team's
shared objections live and where the app's permissions end.

**No Jira reads.** Issue keys are extracted and handed to the agent with a note saying the
requirement itself lives in Jira, where the agent's own Jira tools are better than anything this
app could build.
