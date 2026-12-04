# Submitting and operating a Forge app entry

Everything here was learned by getting it wrong first. It is written down because each item cost
between one and three sessions to diagnose, and none of them is discoverable from the documentation.

---

## 1. The install link

A judge installs the app through a signed URL:

```
https://developer.atlassian.com/console/install/<appId>?signature=<1457 chars>&product=bitbucket
```

**Where it lives.** Developer console → *your app* → **Manage → Distribution** → scroll to
**Installation link** → the `<input>` whose id starts with `installationLinkUrl`. It is rendered
lazily below the fold; it is not in the DOM until you scroll to it.

**It must be read from the console, never from a file.** The signature can be rotated, and rotation
silently kills every copy of the old URL. The one recorded in `PASTE.md` was re-read on 2026-12-04
and turned out to be identical (1,457 chars, same prefix) — but that is a finding, not a guarantee.

**Two selectors that lie.**

- `[id^="installationLinkUrl"]` matches the **`<label>`** before the `<input>`. A label has no
  `.value`, so the element reads as missing and the script reports "not found" while the input sits
  there populated. Use `input[id^="installationLinkUrl"]`.
- `document.title` on the console reads `Developer console` whether you are on the app page, the
  distribution page, or an error page. Do not use it to decide where you are; use `location.href`.

**Verify it renders, not just that it 200s.** The URL returns a 271-byte SPA shell to `curl` — a
`200` proves nothing. Load it in a browser and read the text: a live link renders
`precedent / By sibo peng / Get app / For bitbucket`. If the signature is dead you get an error page
instead. Do not put a link on a public page that you have only `curl`-ed.

### Marketplace listing and the install link are mutually exclusive

The console states it plainly, in the side panel of the Distribution page:

> once your app has a license in the app manifest, or has been submitted for listing on Marketplace,
> it can't be shared via installation link. In order to share and test this app, you'll need to copy
> the app's code, create a new, unlicensed version of the app, and share that version via
> installation link.

So the $1,500 *Best Marketplace published app* bonus is not a free addition to a submission that
depends on a share link: listing the app turns the judge's install path off. The only way to hold
both is to duplicate the app — a second registration, a second deploy, a second install link — and
ship the duplicate to judges while the original goes to Marketplace. That was considered and
rejected for Codegeist 2026: it risks the primary install path for one slot in a six-way bonus.

---

## 2. Cloudflare managed challenge

`devpost.com` serves a managed challenge to automated tabs. Navigating and waiting is not enough —
the challenge runs JS and a Worker, and **a background tab is throttled**, so it can sit on
"Just a moment..." forever.

What works: `page.bringToFront()` before the wait, then hold ~60 s and check. In practice the
challenge cleared on the **second** round once the tab was focused, after failing four rounds
unfocused across two sessions.

```js
await page.bringToFront();
await page.goto(url, { waitUntil: 'commit' });
await sleep(60000);
// then check document.title for /just a moment/i and retry
```

Note that `waitUntil: 'commit'` returns long before the challenge resolves. That is intended: the
hold is the mechanism, not the navigation.

---

## 3. Editing the Devpost project

The edit form is `https://devpost.com/software/<slug>/edit`. Two field ids matter:

| Field | Selector |
|---|---|
| body | `#software_description` (textarea) |
| video | `#software_video_url` (input[type=url]) |

**Locate a field by its current value, not by guessing a name.** The video field was found by
searching every input for the old video id. A wrong guess on this form is not recoverable by undo —
one Save submits everything, so a mis-filled field overwrites the submission.

**One save rewrites the whole project.** Saving the video URL re-submits the description too. Verify
both afterwards: fetch the public page and assert that the new video id is present, the old id is
absent, and the body's distinctive strings are still there.

**`curl` reaches the public page even when the browser is challenged**, so a public-page fetch is a
valid verification path for content (not for authenticated edits).

---

## 4. Uploading to YouTube

`www.youtube.com/upload` redirects to `studio.youtube.com`, and the upload `<input type=file>` is
hidden and mounts late. A fixed sleep after navigation will miss it.

**Go straight to the channel's upload URL**, which opens the dialog itself:

```
https://studio.youtube.com/channel/<channelId>/videos/upload?d=ud
```

Then **poll** for `ytcp-uploads-dialog` and for a file input across every root, shadow roots
included — a `document.querySelector('input[type=file]')` that returns nothing does not mean the
input is absent.

If a dialog is already open, attach to it and do not navigate. Navigating throws away a dialog that
is already mounted and buys another 90-second wait.

Form ids are language-independent: `#title-textarea #textbox`, `#description-textarea #textbox`,
`#next-button`, `#done-button`, and radios by `name` (`NOT_MFK`, `PUBLIC`). The UI was in Chinese
throughout and none of these changed.

---

## 5. Captions

Generate the SRT from the narration script and the segment clock (`video/make-srt.mjs`). Three
things that went wrong:

- **Never `slice()` a wrapped cue to two lines.** The first version did, and silently dropped the
  last word of every sentence that needed three lines. Break into lines first, group lines two at a
  time into cues, then apportion time — text is then never asked to fit a box.
- **Do not merge short cues by extending the previous cue's end.** That also drops the text: the
  words disappear while the time remains. A 0.4 s cue showing one trailing word is correct; if it
  reads as a flicker, borrow time from the previous cue's *end* so the boundary moves and no text is
  lost.
- **libass sizes text against a 288 px reference**, so `FontSize=26` on a 1200 px video renders at
  roughly 4× that and covers a fifth of the screen. `FontSize=10` is right for 1200 px. Check a
  frame before uploading — the number in the filter means nothing on its own.

Style that reads well over a dense UI:

```
force_style='FontName=Arial,FontSize=10,BorderStyle=3,Outline=1,Shadow=0,MarginV=14,
BackColour=&H70000000,PrimaryColour=&H00FFFFFF'
```

`BorderStyle=3` draws the box; in ASS, alpha is inverted (`00` opaque, `FF` transparent).

---

## 6. Browser automation traps that cost real time

- **Select tabs by URL, never by index.** `ctx.pages()[0]` is whatever happens to be first, and it
  changed between runs — one script hijacked the Atlassian console tab because no YouTube tab
  existed at that moment, and a working read looked like a missing element.
- **`curl` and the browser are not on the same network path.** A newly published video returned an
  empty body to `curl` six times over four minutes while the browser got `200` from the same URL.
  Before concluding "it is not live", re-test through the other channel.
- **A challenge that never clears may be a focus problem**, not a bot-detection verdict. Try
  `bringToFront()` before concluding you are blocked.
- **Prefer `waitUntil: 'commit'` + an explicit poll** over `domcontentloaded` plus a sleep. Every
  fixed sleep in this project eventually became a race.
