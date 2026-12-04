# Codegeist 2026 — submission state

Track: **Apps for Software Teams**. Bonus: **not claimed** — see "Why no MCP bonus" below.

Deadline: **22 Dec 2026, 12:00 PT** (23 Dec 04:00 Beijing). Judging 5 Jan – 3 Feb 2027, results
around 15 Feb 2027. Scored equally on technological implementation, design, potential impact,
innovation, presentation — after a pass/fail viability screen.

## Where the build actually is

| Piece | State |
|---|---|
| Problem statement + evidence base | done, `DESIGN.md` §1–3 |
| Tool derivation from application purpose | done, `DESIGN.md` §5 |
| Forge manifest (`rovo:mcp` + 4 actions + 5 functions + Bitbucket PR panel) | done, `forge lint` clean |
| Pure engine (classify / cluster / rank / compose) | done, tests passing |
| Five handlers incl. failure paths | done, passing through a stubbed `@forge/api` |
| Developer Space + app registration | done — space `precedent`, app `bfc8bf38-cc18-42df-b7f8-fbf07641a58b` |
| `forge deploy` to `development` | done — **Runs on Atlassian eligible** |
| `forge install` on `bitbucket.org/precedent-demo` | done |
| Custom UI PR overview panel rendering live findings | **done** — "defect · raised on 2 pull requests · #2, #1" |
| Demo repository with real diffs + inline comments | done — PRs #1–#4 merged, #5 open (`payments-service`) |
| `forge deploy` to `production` | done — **v2.2.0**, installed on the demo site |
| Panel: clickable citations, in-place evidence, skeleton | **done and verified live** — 16/16 checks, `video/verify-panel.mjs` |
| Panel: "Not applicable here" persisted in app storage | **done and verified live** — dismiss survives a reload, undo restores |
| Distribution sharing + judge-installable link | **done** — Sharing with anyone, Bitbucket only |
| Demo video (1:52, 1920x1200, captions burned in) | **live, public** — https://youtu.be/-rFAhgY_K7I |
| Devpost page carries a working install link | **done** — "Try it in two minutes" is the first section, link verified to render the install page |
| Marketplace listing (the $1,500 bonus) | **considered and rejected** — listing disables the install link; see below |
| Devpost submission | **submitted 2026-12-04** — https://devpost.com/software/precedent-a06uyv |

### Closed, and what closing them cost

**1. The Devpost body describes the panel as it now is.** `video/about2.md` was applied in place on
2026-12-04 and verified by fetching the public page. It has since been superseded by `about3.md`,
which adds a "Try it in two minutes" section at the top.

**2. The video shows the panel that shipped, with captions burned in.**
https://youtu.be/-rFAhgY_K7I — 1:52, 1920×1200, public. `video/make-srt.mjs` generates the SRT from
`narration.json` and the segment clock, and asserts two properties that the first version violated:
no script word missing from the captions, and no cue overlapping the next.

**3. The page now has an install link.** This was the largest gap left after submission: the public
page carried no `developer.atlassian.com` URL at all, so a judge could read the code and watch the
video but had no way to install the app. The link was re-read from the console (identical to the
recorded one, so the signature had not rotated), **verified to render the install page** rather than
merely return 200, and placed in the first section of the body.

Still missing from the video, stated plainly: **no empty-state shot.** There is no honest way to
show it — every pull request in the demo repository has findings, and a staged empty state would be a
mock presented as the product. `npm run preview` can render one from a fixture, which is why it is
not in the video.

### Why the Marketplace bonus was declined

`Best Marketplace published app` is $1,500 to six projects, and its bar is low: published, or merely
*submitted for listing*. It looks like free money next to a main prize. It is not.

The console says, in the Distribution page's own side panel:

> once your app has a license in the app manifest, or has been submitted for listing on Marketplace,
> it can't be shared via installation link.

Listing the app turns off the exact mechanism a judge uses to install it. Holding both means
duplicating the app — a second registration, a second deploy, a second install link — and shipping
the unlicensed duplicate to judges while the original goes to Marketplace. That trades a real risk to
the primary install path for one slot in a six-way bonus, so it was declined rather than half-done.

### Operational notes worth keeping

- The Cloudflare managed challenge clears in a **focused** tab; a background tab is throttled and can
  sit on "Just a moment..." indefinitely. It also escalates: after nine failed rounds in one evening
  it began refusing the site root too, and only a human solving it in the visible window reset it.
- `SUBMISSION-OPS.md` records every one of these traps with the evidence, so the next submission does
  not pay for them twice.

### How the original form was filled

`PASTE.md` is a field-by-field sheet — name, pitch, category, video URL, the current signed
install link, install instructions, built-with tags, and the body from `DEVPOST.md`.

It could not be filled from here. Cloudflare serves a managed challenge to
`codegeist2026.devpost.com` from this browser profile and never resolves it for an automated tab
(four attempts, 30 s each, all `Just a moment...`), and shell `curl` cannot reach it through the
proxy. The form has to be pasted in a normal window. Submission is public and irreversible, so the
final button stays with the user.

Installation link for judges (regenerate in the developer console if it is ever rotated — the old
one dies when you do):

```
https://developer.atlassian.com/console/install/bfc8bf38-cc18-42df-b7f8-fbf07641a58b?signature=<rotating>&product=bitbucket
```

The live install link is the one shown on
`https://developer.atlassian.com/console/myapps/bfc8bf38-cc18-42df-b7f8-fbf07641a58b/manage/distribution`;
the signature is long and rotates, so paste it from there into Devpost rather than from this file.

## Why no MCP bonus

`Best app with Atlassian MCP` requires the `rovo:mcp` endpoint to be reachable by the judge's
agent. A Bitbucket-only site has no Rovo, so `admin.atlassian.com → Apps → Sites → Connected apps`
does not exist there and the endpoint cannot be exposed — verified, see the trap below. The
modules stay in the manifest because they cost nothing and are correct on a Jira+Confluence site,
but claiming the bonus would mean inviting a judge to check something that does not work on the
install link we hand them. Losing presentation points for a $1,500 long shot is a bad trade.

## Remaining steps, in order

1. Video: the five-beat narrative in `DESIGN.md` §8, under five minutes, public on YouTube. The
   one shot that matters is the blocking objection appearing before the reviewer reads the diff.
2. Write-up: map to the five criteria — implementation, design, impact, innovation,
   presentation. The impact argument is `DESIGN.md` §1; cite it, do not restate it.
3. Devpost form: category `Apps for Software Teams`, no bonus, installation link + three lines of
   install instructions (admin on a Bitbucket site → open the link → choose the site → approve
   the scopes → open any pull request → the Precedent panel is in the right column).
4. Optional, only if time remains: add a second seeded repository so the demo does not depend on
   a single hand-built history.

## Judging points worth making explicitly

- **The research is load-bearing, not decoration.** 14% of review comments find defects; 18% are
  clarification and 15% alternatives. That is why the tool targets intent rather than bugs, and
  it is why the brief reports the team's own distribution back to them.
- **The platform constraint was found and designed around**, not stumbled into. `DESIGN.md` §5b.
- **No LLM in the app** is a reasoned decision with three arguments, not a shortcut. `DESIGN.md` §6.
- **Everything except `source.js` is pure**, which is why the harness can verify the real handlers
  without a deploy. Show `harness/handlers.mjs` in the video for thirty seconds; it is the cheapest
  possible proof that the thing works.

## Traps already hit (do not re-hit)

- `@forge/api` 8.x no longer re-exports `storage`. Use `@forge/kvs`; its TTL is `{value, unit}`,
  not `{ttlSeconds}`. `storage:app` is required in `permissions.scopes`.
- `forge@16` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`. Node 24.18.0 fails — a `.24`
  upgrade is not automatically enough.
- **`@forge/cli-shared` deletes `credentials.json` whenever its Windows ACL hardening step
  throws**: `secureStorage()` catches, runs `fs.rm(credentialsFilePath)`, then throws. Symptom is
  a login that reports success and then "not logged in" on the very next command, with no
  credential file left anywhere. Workaround that bypasses the file entirely: set `FORGE_EMAIL`
  and `FORGE_API_TOKEN` as user environment variables (`setx`); `getCredentials()` short-circuits
  on them. `forge.sh` wraps that.
- **Action `description` is capped at 255 characters**, and `forge lint` reports the violation as
  `MANIFEST_INVALID_RULE ... must NOT have more than 255 characters` at a misleading `1:0`
  position. Three of the four descriptions had to be rewritten.
- `forge install` needs a workspace **URL** (`https://bitbucket.org/<slug>`), not `bitbucket.org`,
  and a `--developer-space-id` must already exist — creating one non-interactively requires the
  GraphQL `createDeveloperSpace` mutation, since the CLI only offers `developer-spaces list`.
- `requestBitbucket` needs a workspace **id**, not the slug.
- Action `inputs` are flat `{title, type, required, description}` only — no nested objects. This is
  why `changedPaths` is a comma-separated string rather than an array.
- A regex with a trailing `\b` makes `double[-\s]?charge` miss `double-charges`. That single
  character was hiding the most important objection in the fixture.
- Plain Jaccard scores 0.25 on two phrasings of the same objection when one is twice as long. The
  overlap coefficient is what makes cross-length clustering work.
- Replies ("thanks, added it") must be excluded from recurrence counts or one conversation looks
  like a pattern.
- **Bitbucket no longer creates a workspace in place.** The "创建/创建工作区" button on
  `bitbucket.org/account/workspaces` hands off to
  `www.atlassian.com/try/cloud/signup?bundle=bitbucket`, i.e. it provisions an Atlassian Cloud
  site. `/account/new-workspace/`, `/account/workspaces/create/`, `/account/create-workspace/` and
  `/workspaces/create/` are all 404 — do not guess those URLs.
- **That signup page cannot complete from a mainland-China network, for a reason that has nothing
  to do with the user or the browser.** The page loads reCAPTCHA Enterprise from
  `www.recaptcha.net/recaptcha/enterprise.js`, whose loader then fetches its payload from
  `https://www.gstatic.cn/recaptcha/releases/<hash>/recaptcha__zh_cn.js`. Atlassian's CSP on that
  page allowlists `*.gstatic.com` and **not** `*.gstatic.cn`, so the payload is blocked
  (`requestfailed ... errorText: "csp"`). `window.grecaptcha` stays a stub — `grecaptcha.ready` is
  `undefined` — no token can be minted, the submit button sits at `Starting...`, and **no signup
  POST is ever issued**. The UI then falls back to "Something went wrong on our end" plus an Issue
  ID. The host choice is geo/IP driven, not locale driven: forcing `en-US` still yielded
  `gstatic.cn` and `recaptcha__zh_cn.js`. The same release file returns 200 from
  `www.gstatic.com` when fetched through a proxy, so the file is fine — only the host is wrong.
  Fix: give the browser a non-mainland-China egress (global/TUN proxy, not a PAC that sends
  `gstatic.cn` direct), then confirm in DevTools that the reCAPTCHA request goes to
  `www.gstatic.com` and that `typeof grecaptcha.ready === "function"`.
- The Forge API token carries no Bitbucket scope, so it cannot be used to verify account state:
  `api.bitbucket.org` answers "API Token provided has no Bitbucket scopes" and
  `https://api.atlassian.com/me` is a 401. Diagnose through a real browser session instead.
- When driving a browser to diagnose Atlassian login, Playwright's own launch sets
  `navigator.webdriver = true` and Atlassian rejects it with "此浏览器或应用可能不安全". Attaching
  over CDP (`chromium.connectOverCDP`) to an Edge the user started with
  `--remote-debugging-port=9222` leaves the flag `false` and the login works.
- **Bitbucket has no Rovo.** A workspace created through `activate-product` with
  `useCcpPlatform: false` is a classic Bitbucket-only site: `admin.atlassian.com → 应用 → 站点`
  reports "No sites found", so the `Apps → Sites → Connected apps` switch that exposes a
  `rovo:mcp` server does not exist there. `https://mcp.atlassian.com/forge/<appId>` answers
  `401 {"error":"invalid_token"}` regardless. `action` and `rovo:mcp` are Rovo modules, not UI
  modules — declaring only those installs an app that renders nowhere.
- The UI modules that actually exist for Bitbucket are the `bitbucket:*` family (PR card, PR
  overview panel, PR action, repo code overview card/panel/action, settings menu pages). One of
  them is mandatory if the app is to be visible at all.
- Seeding a demo repo over the browser session: relative API paths under `bitbucket.org` need the
  `!api` prefix (`/!api/2.0/...`), writes need the `X-CSRFToken` header from the `csrftoken`
  cookie, creating a repository needs an explicit `project: { key: 'PROJ' }` or it 400s with
  "You can't create repositories under this project", and new repositories are seeded on
  **master**, not main.
- `forge deploy` packages the UI module's `resources` entry as a hosted-resource zip, and the
  generated NativeUI bundle can come out containing **only node_modules and the webpack runtime**
  (verified from `main.js.map`: 261 sources, zero app sources; byte-identical bundle with and
  without a `resolver`). Symptom: the panel iframe loads, `main.js` returns 200, body stays
  empty, `forge logs` shows no resolver invocation, and even a one-line `Text` component does not
  render. Diagnose with `forge deploy --verbose` to find the `forge-native-ui-*` temp dir, then
  read its sourcemap.
- **`route` from `@forge/api` rejects an interpolated prefix.** `route\`${API_ROOT}/repositories/${id}\``
  throws `Disallowing path manipulation attempt` because `escapeParameter` refuses any interpolated
  value containing `/`, `\`, `?`, `#` or `..` (see `node_modules/@forge/api/out/safeUrl.js`). The
  API prefix has to be a literal inside every template: `route\`/2.0/repositories/${id}\``.
- **A Custom UI resolver receives one object, not `(payload, context)`.** The shape is
  `{ call: { functionKey, payload }, context, contextToken }`, so the data the iframe passed to
  `invoke()` is `request.call.payload`, and the platform context — including `workspaceId` and
  `extension.repository.uuid` — is `request.context`. Reading `payload.repositoryUuid` off the
  top level silently yields `undefined`, and every log line then blames the wrong layer.
- **A Bitbucket module context carries identifiers only as UUIDs**, never slugs:
  `context.workspaceId` and `extension.repository.uuid` both arrive braced
  (`{581a7edb-…}`). `GET /2.0/repositories/{uuid}` 404s with "No workspace with identifier
  '{uuid}'" — Bitbucket parses the single segment as the workspace. Pass both segments and keep
  the braces; that one request also returns `full_name` and the slugs the rest of the code wants.
- **Forge serves Custom UI resources as `cache-control: immutable, max-age=1728000`.** A panel
  whose markup stays stubbornly unchanged across deploys is usually the browser replaying the
  first `app.js` it ever saw — including across deploys, and including while the *function* side
  does update, which makes it look like the frontend never ran. Fix: hash the asset filename at
  build time (`app.<hash>.js`) and rewrite `index.html`, and drive observation with
  `Network.setCacheDisabled` over CDP.
- **The iframe CSP blocks inline styles.** `x-amz-meta-csp` on the served resource leaves
  `style-src` empty, so a `<style>` block in `index.html` is silently dropped and the panel
  renders as unstyled black-on-white text. Ship a `.css` file next to `index.html`.
- **Blobs do not survive `page.evaluate`.** Building `new Blob([content])` in Node and passing it
  into the page serialises it to `{}`, so `v instanceof Blob` is false, `FormData.append` stores
  `"[object Object]"`, and every seeded file — and therefore every branch — has an identical,
  useless body. Diffstat then returns `size: 0` for every PR and the app has nothing to match on.
  Pass plain strings into the page and construct the Blobs there.
- **Distribution is off by default, and that alone fails the viability screen.** A Forge app with
  distribution status `Not sharing` can only be installed by its contributors — a judge clicking
  the link gets nowhere. Deploying is not enough: deploy to `production`, then developer console →
  Distribution → Edit → *Sharing with anyone*, fill the required details (*Company/Department*,
  *Customer support contact*, *Privacy policy* are all mandatory and the Save silently does
  nothing if one is blank), then tick the product. The product checkboxes stay `disabled` until
  the details are saved, so "the checkbox won't click" is a missing-field symptom, not a UI bug.
- **Why the MCP bonus is out of reach on this account, precisely.** `precedent-demo` is a standalone
  Bitbucket *workspace*, not an Atlassian Cloud *site*: `admin.atlassian.com/o/<org>/sites` reports
  "显示 0 个项目（共 0 个）", the left nav offers 站点/应用/人工智能和 Rovo but `…/o/<org>/rovo`
  returns "未找到您需要的页面", and `…/o/<org>/apps` is a 404. Connected apps — the switch that
  exposes a Forge app's `rovo:mcp` endpoint to outside agents — lives under a site, so with zero
  sites there is nothing to switch. The route back in is to create an actual Jira/Confluence Cloud
  site and install the same app there; that requires an interactive login (the account is
  Google-linked and Google asks for a passkey), so it cannot be done unattended.
- **Creating a Cloud site rate-limits fast, and the UI hides it.** `POST
  https://www.atlassian.com/gateway/api/bxp/signup/activate-product` answers **429** after a few
  attempts, and the form reports it as "Something went wrong on our end. Please try again." with an
  Issue/Trace ID — indistinguishable from the reCAPTCHA failure above. Watch the network tab, not
  the message. `grecaptcha.enterprise.execute` being a function is the real readiness signal here;
  `grecaptcha.ready` belongs to v2 and is legitimately `undefined` on these pages, so checking it
  produces a false negative and stalls the flow.
- **Never `browser.close()` a `connectOverCDP` connection.** It closes the user's browser, and with
  it whatever tab was mid-flow (a half-submitted signup, in our case). Disconnect by letting the
  process exit instead.
- **The signup limit is a gateway budget, not a per-endpoint cooldown.** Headers on the 429:
  `x-ratelimit-limit-persecond: 1`, `perminute: 5`, `perhour: 10`, plus
  `retry-after-perday: ~82935` (≈23h). One submit already spends three gateway POSTs
  (`hostname/cloud/availability/check`, `preferencesV2/consent-config`, `bxp/signup/activate-product`),
  so the form 429s on its own third request once the second-bucket is spent. Spacing only
  `activate-product` does not help; spacing the whole `gateway/api` family delays hydration and
  breaks the form fill. Verdict: this needs a fresh daily budget, i.e. "try tomorrow", not
  "wait an hour" — which is why the MCP bonus was dropped rather than chased.
