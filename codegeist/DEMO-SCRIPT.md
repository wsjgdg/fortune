# Demo video — as recorded

`video/demo.mp4` — **1:52**, 1920×1200, 30 fps, H.264 + AAC. Five narration segments, no music, no
slides, no cuts to a terminal. Every frame is the real Bitbucket UI on real data from
`precedent-demo/payments-service`.

Published as **https://youtu.be/y-v3hrAsr6Y** (public), and that is the link the Devpost project
embeds. `video/ytupload5.mjs` is the script that uploaded it; it drives the channel's upload URL,
which opens the dialog on its own.

Re-recorded after the panel's citation work: the cited pull request ids are links, each finding
expands into the comments it was clustered from with the term that matched, and every finding
carries a *Not applicable here* button. The narration is unchanged — it was already true of the
older take — so the audio track is the same one, re-synced to the new frames.

The previous take is at `d0d341c:codegeist/video/demo.mp4` in git history — `git show
d0d341c:codegeist/video/demo.mp4 > old.mp4` gets it back. A copy is also kept locally as
`video/demo-2026-12-04-old.mp4`, deliberately not committed: git already holds that byte-for-byte,
and committing it again would add 5.9 MB to the repository for a duplicate. That older take shows
the panel before the ids were links, before the evidence blocks, and before the dismissal button.

The narration is synthesised (edge-tts, `en-US-AndrewNeural`) and the visuals are driven by script
against the same clock, so the cue boundaries and the sentence boundaries are the same numbers — see
"how it was made" below.

## Timeline

| Video | Narration | On screen |
|---|---|---|
| 0:00.0 | — | PR #5, *Files changed*: the diff that reintroduces the retry |
| 0:01.8 | **01-open** | "This is a payments pull request…" |
| 0:09.6 | | cut to PR #2, merged: the inline comment that is the only record |
| 0:17.7 | **02-panel** | PR #5 *Overview*, scrolled to the Precedent panel |
| 0:20.5–0:35.8 | | slow scroll through the panel, both findings readable |
| 0:41.7 | **03-proof** | PR #2 diff, comment in the middle of frame |
| 0:53.3 | | PR #1 *Activity*, its comment in different words |
| 1:03.3 | | back to the panel — the two ids, `#2, #1` |
| 1:09.9 | **04-mechanism** | merged pull request list: the corpus the panel drew from |
| 1:21.3 | | the panel again, footnoted "4 merged pull requests · 4 review comments · 4 with review history" |
| 1:41.7 | **05-close** | PR #3, a different objection — the panel is not a one-trick result |
| 1:54.2 | — | end |

## Narration

**01-open** (0:01.8)

> This is a payments pull request. Somewhere in this diff is a mistake this repository has already
> made, reviewed, and fixed. The reviewer is about to rediscover it from scratch, because the only
> record of it is a comment on a pull request that was merged months ago.

**02-panel** (0:17.7)

> Same pull request. Same panel they were already going to read. Precedent says: a defect, raised on
> two previous pull requests, with their ids. In the reviewer's own words: this retry sends a new
> idempotency key, so a retried charge double-charges the customer. Reuse the key from the original
> attempt. And one line of work: confirm this failure mode cannot occur in your diff.

**03-proof** (0:41.7)

> Pull request two, merged three weeks ago: this retry sends a new idempotency key, so a retried
> charge double-charges the customer. Pull request one, a month earlier, different file, different
> reviewer, different wording: the key is generated per call, so a retry sends a new one and the
> customer is charged twice. Two people, two files, one objection. That is the unit this app counts.
> Not a similarity score. The same thing said twice.

**04-mechanism** (1:09.9)

> Under it, three steps, all deterministic. Changed paths come from the diffstat. Closed pull
> requests that touched those paths, or their neighbours, are pulled in. Their comments are
> classified and clustered, with inflections folded, so charged twice and double-charges count as one
> objection, not two coincidences. Then ranked, and cited. No language model. A citation has to be
> reproducible, and a taxonomy has to be auditable. It also means nothing leaves Atlassian, so the
> app is eligible for Runs on Atlassian.

**05-close** (1:41.7)

> Precedent. Your repository already knows which objections keep coming back. It just never told the
> next reviewer. One panel, before the diff. No model in the loop.

## How it was made

`video/` is the pipeline; re-running it reproduces the file.

| Step | Script | What it does |
|---|---|---|
| Narration | `tts.py` | five segments via edge-tts, writes `narration.json` with durations |
| Audio bed | `ffmpeg` | each segment padded to +0.4 s of silence at 48 kHz, concatenated → `narration.wav` (110.368 s) |
| Timeline | `timeline.json` | segment starts derived from the padded WAVs, not from the TTS metadata |
| Staging | `stage.mjs` | six tabs loaded and scrolled to their cue position, screenshots each frame for review |
| Recording | `record2.mjs` | `Page.startScreencast` on the visible tab, cues scheduled against the first frame's own timestamp |
| Assembly | `ffmpeg` | frames → H.264 at 30 fps, narration delayed by the 1.8 s lead |

Two instrument choices are worth recording, because both were wrong the first time:

- **Desktop capture (`gdigrab`) is unusable here.** It grabs whatever window is on top, and the
  window on top while these commands run is the IDE — the first take was 114 seconds of the wrong
  application. `Page.startScreencast` reads the compositor instead: no occlusion, no window chrome,
  and every frame carries an epoch timestamp.
- **`page.bringToFront()` is a no-op over `connectOverCDP`.** The tab scrolled but never became
  visible, so the recording stayed on the opening tab. `Target.activateTarget` on a browser-level
  session switches it; `document.visibilityState` confirms the switch landed before the cue counts
  as done.

## Upload

YouTube, **public or unlisted-with-link** (judges must be able to open it). Suggested fields:

- Title: `Precedent — review precedent for Bitbucket`
- Description: `Precedent surfaces objections your reviewers have already raised on this code, with
  the pull requests that prove it. Built for Codegeist 2026. Runs on Atlassian, no language model in
  the loop.`
- Visibility: unlisted is enough; paste the URL into the Devpost field `Demo Video`.

## Do not

- Do not claim MCP, Rovo or an agent demo. The endpoint cannot be exposed on this kind of site, and
  the submission does not claim the bonus.
- Do not narrate the platform traps. They belong in `SUBMISSION.md`, where they read as evidence of
  depth instead of an excuse.
- Do not re-upload a take with a visible browser tab bar, notifications, or a second window — the
  capture is page-only by construction, and anything else means the wrong pipeline ran.
