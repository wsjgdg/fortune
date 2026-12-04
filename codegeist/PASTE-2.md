# Devpost — the update to paste

The project is already submitted: <https://devpost.com/software/precedent-a06uyv>

Everything below describes what shipped **after** that submission. The submission is not
withdrawn — it is edited in place.

## Why this is a manual paste

Cloudflare serves a managed challenge (`Just a moment...`) to the edit page from this browser
profile, the same wall that made the original form a manual paste. The automated attempt navigated
once, held 75 seconds without touching the page, and got the challenge anyway. Nothing was retried
past that.

## What to do

1. Open <https://devpost.com/software/precedent-a06uyv> and choose **Edit project**.
2. In the **About project** field, replace everything with the contents of
   **`video/about2.md`**.
3. Save. The video link, tags and team do not change.

## What changed in the text

| Section | Change |
|---|---|
| What it does | the cited ids are links; each finding expands into the comments it was clustered from, with the matched term; *Not applicable here* persists and is undoable; a skeleton with a seconds counter replaces the blank panel |
| How we built it | adds the benchmark: 7.5 ms at the panel's 30 pull requests, 32.7 ms at the 150 ceiling, 509 ms at 2,000 — and the quadratic defect it exposed (16.2 s → 0.51 s after ranking against a fixed sample of 64) |
| Challenges | adds the two that cost the most: a feedback button that reported success while storing nothing (a function key the iframe never reached), and a platform cache that served a four-deploy-old bundle for twenty days |
| Accomplishments | 43 assertions in one no-install command; 16 live browser checks against the deployed panel, all passing; `npm run preview` for the four visual states |
| What's next | drops "mark a finding not applicable", which now exists; adds feeding dismissals back into ranking |

## Numbers to quote if a judge asks

- Engine: **7.5 ms** for 30 pull requests / 300 comments; **509 ms** for 2,000 / 20,000; heap under
  **1 MB** in every case.
- Panel: **37 Bitbucket requests cold, 21 warm** on the demo repository — the path index turns one
  diffstat per pull request into one request for the whole repository on the second open.
- Tests: **11** engine assertions + **32** handler checks + **16** live browser checks.
