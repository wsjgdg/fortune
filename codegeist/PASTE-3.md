# If the Devpost edit has to be done by hand

Only two fields change. Everything else on the form stays as it is.

## Field 1 — Demo video URL

Edit page: <https://devpost.com/software/precedent-a06uyv/edit>

Find **Demo video link** and replace its contents with exactly:

```
https://youtu.be/-rFAhgY_K7I
```

That is the captioned re-record. The previous id (`y-v3hrAsr6Y`, and before it `cZ25_m_RcTY`) should
not appear anywhere on the page afterwards.

## Field 2 — Description

The full body is `video/about3.md` (11,686 characters). It is the current body plus a new opening
section, **"Try it in two minutes"**, which carries the signed install link. That section is the
reason for this edit: until now the page had no Atlassian URL at all, so a judge could read the code
and watch the video but had no way to install the app.

Copy the whole file, not part of it — the first line must be `## Try it in two minutes` and the last
must be the "What's next" bullet about Confluence.

## Then

One **Save**. This form submits every field at once, so there is no partial save and no undo.

## Verify afterwards

The public page is the source of truth, not the editor's "saved" message:

```bash
curl -sL "https://devpost.com/software/precedent-a06uyv" -o /tmp/dp.html
grep -o 'youtube.com/embed/[A-Za-z0-9_-]*' /tmp/dp.html      # expect -rFAhgY_K7I
grep -c 'console/install' /tmp/dp.html                      # expect 1
grep -c 'cZ25_m_RcTY\|y-v3hrAsr6Y' /tmp/dp.html              # expect 0
```

## Why it is not automated

`devpost.com` serves a Cloudflare managed challenge to this browser profile. Tonight it cleared on
the second focused round for the video swap, then refused nine consecutive rounds across the site
root and the project page — repeated hits raise the bar for the whole profile. See
`SUBMISSION-OPS.md` §2.
