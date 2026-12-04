# fortune

A workspace for competition entries. Each entry lives in its own subdirectory with its own README.

| Entry | What it is | Status |
|---|---|---|
| [`codegeist/`](codegeist/) | **Precedent** — a Bitbucket Forge app that surfaces review objections your team has already raised, before the next reviewer reads the diff. Entry for Codegeist 2026, track *Apps for Software Teams*. | submitted |

## codegeist/

Read in this order:

- [`codegeist/README.md`](codegeist/README.md) — what the app is and how to run it
- [`codegeist/DESIGN.md`](codegeist/DESIGN.md) — problem, evidence base, and why the engine is deterministic
- [`codegeist/DEVPOST.md`](codegeist/DEVPOST.md) — the submission write-up
- [`codegeist/SUBMISSION.md`](codegeist/SUBMISSION.md) — build state, and the platform traps that cost a deploy each
- [`codegeist/video/demo.mp4`](codegeist/video/demo.mp4) — 1:54 demo

The app itself is in `codegeist/precedent/`; it has no runtime dependencies beyond `@forge/api`,
`@forge/bridge` and `@forge/resolver`.

## License

MIT, unless a subdirectory says otherwise.
