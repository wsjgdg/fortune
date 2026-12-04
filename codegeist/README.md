# Precedent

A Rovo MCP server for Bitbucket Cloud that mines a repository's own review history, so a
change arrives with the objections it will provoke attached.

Read **[DESIGN.md](DESIGN.md)** first — it states the problem, the evidence, and why the tool
signatures look the way they do. This file is only how to run it.

## What is here

```
codegeist/
├── ARCHITECTURE.md            file-by-file map, the four engine stages, what is cached and why
├── DESIGN.md                  problem, evidence, tool derivation, platform constraint
├── precedent/                 the Forge app
│   ├── manifest.yml           rovo:mcp module + 4 actions + 5 functions
│   ├── package.json
│   └── src/
│       ├── index.js           the four tool handlers + the panel resolver
│       ├── source.js          Bitbucket REST + Forge storage (the only I/O)
│       └── lib/               pure engine, no Forge dependency
│           ├── normalize.js   REST payload -> records
│           ├── text.js        tokenize, Jaccard + overlap coefficient
│           ├── classify.js    Bacchelli & Bird taxonomy, intent sentence markers
│           ├── precedent.js   path affinity -> cluster -> rank
│           ├── brief.js       compose + coverage scoring
│           └── decisions.js   findings a reviewer marked not applicable
└── harness/                   local verification, no deploy needed
    ├── run.mjs                engine over the fixture + 11 assertions
    ├── handlers.mjs           all six handlers through a stubbed @forge/api, 32 checks
    ├── bench.mjs              30..2,000 pull requests; engine time and request count
    ├── preview.mjs            renders the panel from the fixture, four visual states
    ├── forge-stub.mjs         stands in for @forge/api
    ├── hooks.mjs, register.mjs loader that redirects the @forge/api specifier
    └── fixtures/              captured-shape Bitbucket payload
```

## The panel

The pull request overview panel is the surface a reviewer actually sees. Every citation in it is
checkable from the panel itself:

- the cited pull request ids are links to those pull requests;
- each finding expands into the comments it was clustered from, with the term the clustering
  matched on, so "these are the same objection" can be audited rather than believed;
- *Not applicable here* records the verdict in app storage, the next render drops that finding,
  and dismissed findings stay listed with an undo — suppressed is never the same as missed;
- while the resolver mines the repository the panel shows a skeleton and a live seconds counter.

![The panel on a real pull request](captures/panel-live.png)


## Run it locally

No install, no build, no credentials. Node 22+.

```bash
# from the repository root: engine assertions, then all six handlers end to end
npm test

# engine time from 30 to 2,000 pull requests, and the panel's request count cold vs warm
npm run bench

# render the panel from the fixture — ?state=skeleton | empty | dismissed
npm run preview
```

`npm test` needs no `npm install`: the harness redirects the two Forge SDK specifiers to a local
stand-in, so the real handler code runs against a captured payload with nothing but Node.

```bash
# engine only: brief output + diagnostics + assertions
node codegeist/harness/run.mjs

# the real handlers, through a stubbed @forge/api
node --import ./codegeist/harness/register.mjs codegeist/harness/handlers.mjs
```

Both exit non-zero on failure. Expected output:

```
1. [BLOCKING · 4 PRs] this needs to be idempotent — without an idempotency key a retry will double-charge
   Raised on 4 PRs · 2025-06-18 → 2026-01-23 · #4412, #4601, #4988, #5170
```

## Deploy it

These four steps are interactive — they authenticate in a browser, so they cannot be scripted.

```bash
npm install -g @forge/cli@latest
forge login

cd codegeist/precedent
npm install                # @forge/api ^8.5.1, @forge/kvs ^2.1.3
forge register precedent --non-interactive --personal --accept-terms
                           # fills in app.id, which is `''` in the committed manifest
forge deploy
forge install              # choose Bitbucket, then your workspace
```

`forge@16` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`. Node 24.18.0 is **not** enough.

Then check the scopes in `manifest.yml` survived registration:

```yaml
permissions:
  scopes:
    - read:pullrequest:bitbucket
    - write:pullrequest:bitbucket
    - read:repository:bitbucket
    - storage:app
```

`write:pullrequest:bitbucket` is only needed for `record-decision`. Drop it if you do not want
the app able to write anything. `storage:app` is for the `@forge/kvs` path index cache; the code
degrades to re-fetching if it is absent.

## Use it from an MCP client

The `rovo:mcp` module declares the four tools to Rovo, so a custom agent on a site with Rovo
enabled sees them without further configuration. Being precise about what that has been tested
against: the module is declared and `forge lint` clean, and every handler behind it is exercised
by `npm test` — but this app was built on a free Bitbucket site, which has no Rovo entitlement,
so the in-Rovo surface is the one part of this app that is **declared rather than demonstrated**.
The same handlers are demonstrated through the pull request panel and through the harness.

For an external client:

1. In [Atlassian Administration](https://admin.atlassian.com/) → **Apps → Sites → your site →
   Connected apps**, select the app, and turn the tools on. External exposure is off by default.
2. Build the endpoint from the UUID portion of `app.id`:
   `https://mcp.atlassian.com/forge/<appId>`
3. Add it as a remote MCP server:

```bash
claude mcp add --transport http precedent https://mcp.atlassian.com/forge/<appId>
```

Then complete the OAuth consent screen. Tool calls run as you, against your permissions.

## Known limits

- Bitbucket only. Multiple-app Forge compatibility covers Jira and Confluence, not Bitbucket,
  so a single app cannot read PR review comments and Confluence pages together. DESIGN.md §5b.
- `scanLimit` caps at 150 PRs per call. A first scan of a large repo takes tens of seconds;
  repeat scans hit the 6-hour path index cache in Forge storage.
- The classifier is a lexicon. It reads English review prose; other languages will fall through
  to the default category. `lib/classify.js` is the only file you need to change.
