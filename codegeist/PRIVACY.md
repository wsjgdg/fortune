# Precedent — privacy policy

_Last updated: 3 December 2026_

Precedent is an Atlassian Forge app that shows a reviewer which objections have already been
raised against the part of a repository a pull request touches.

## What the app reads

Within the Bitbucket site where it is installed, the app reads:

- repository metadata (workspace and repository identifiers, slug, full name);
- pull requests: title, description, state, author display name, timestamps;
- the list of file paths each pull request changed;
- pull request comments: text, author display name, timestamp, and the file path an inline
  comment is attached to.

Reads happen through Atlassian's Forge product API (`requestBitbucket`), as the user who
triggered the request where that user identity is available.

## What the app stores

One thing, in Forge-hosted key-value storage, with a six-hour time to live:

- a cache mapping pull request id → the file paths that pull request changed.

This cache exists so a panel render does not re-fetch every diffstat on every page view. It
contains no names, no account identifiers, no comment text, and no code. It expires on its own.

If a reviewer explicitly records a decision, the app writes that decision back as a comment on
the pull request. That comment lives in Bitbucket, under the same access rules as every other
comment on the repository — the app does not keep a separate copy.

## What the app does not do

- It does not send data to any third party. There is no external egress, no analytics, no
  telemetry, and no language model call. The app is eligible for Atlassian's "Runs on
  Atlassian" programme, which requires exactly that.
- It does not store personal data such as account IDs, email addresses, or comment author names.
  Author names appear in a rendered citation ("raised on 2 pull requests · #2, #1") and are
  recomputed from Bitbucket on each request.
- It does not read code content beyond the file paths a pull request changed; it reads diffs as
  path lists, not as source.

## Data retention and removal

The cache expires after six hours. Uninstalling the app from a site removes its stored data.
Anything the app wrote as a pull request comment can be deleted by anyone with permission to
edit that pull request.

## Contact

Support and questions: https://github.com/wsjgdg
