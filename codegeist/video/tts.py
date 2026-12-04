"""Generate the narration with edge-tts and report each segment's duration.

Durations drive the recording: the driver reads them back and sleeps so the picture matches the
words. Requires network access to Microsoft's speech endpoint (no API key).
"""
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

VOICE = "en-US-AndrewNeural"
OUT = Path(__file__).parent / "audio"
SEGMENTS = [
    (
        "01-open",
        "This is a payments pull request. Somewhere in this diff is a mistake this repository "
        "has already made, reviewed, and fixed. The reviewer is about to rediscover it from "
        "scratch, because the only record of it is a comment on a pull request that was merged "
        "months ago.",
    ),
    (
        "02-panel",
        "Same pull request. Same panel they were already going to read. Precedent says: a defect, "
        "raised on two previous pull requests, with their ids. In the reviewer's own words: this "
        "retry sends a new idempotency key, so a retried charge double-charges the customer. "
        "Reuse the key from the original attempt. And one line of work: confirm this failure mode "
        "cannot occur in your diff.",
    ),
    (
        "03-proof",
        "Pull request two, merged three weeks ago: this retry sends a new idempotency key, so a "
        "retried charge double-charges the customer. Pull request one, a month earlier, different "
        "file, different reviewer, different wording: the key is generated per call, so a retry "
        "sends a new one and the customer is charged twice. Two people, two files, one objection. "
        "That is the unit this app counts. Not a similarity score. The same thing said twice.",
    ),
    (
        "04-mechanism",
        "Under it, three steps, all deterministic. Changed paths come from the diffstat. Closed "
        "pull requests that touched those paths, or their neighbours, are pulled in. Their "
        "comments are classified and clustered, with inflections folded, so charged twice and "
        "double-charges count as one objection, not two coincidences. Then ranked, and cited. "
        "No language model. A citation has to be reproducible, and a taxonomy has to be auditable. "
        "It also means nothing leaves Atlassian, so the app is eligible for Runs on Atlassian.",
    ),
    (
        "05-close",
        "Precedent. Your repository already knows which objections keep coming back. It just never "
        "told the next reviewer. One panel, before the diff. No model in the loop.",
    ),
]


def duration(path: Path) -> float:
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(out.stdout.strip())


async def main() -> None:
    OUT.mkdir(exist_ok=True)
    manifest = []
    for name, text in SEGMENTS:
        path = OUT / f"{name}.mp3"
        await edge_tts.Communicate(text, VOICE).save(str(path))
        secs = duration(path)
        manifest.append({"name": name, "path": str(path), "seconds": round(secs, 2), "text": text})
        print(f"{name:14s} {secs:6.2f}s  {len(text.split()):3d} words")
    total = sum(m["seconds"] for m in manifest)
    print(f"{'TOTAL':14s} {total:6.2f}s")
    (Path(__file__).parent / "narration.json").write_text(json.dumps(manifest, indent=2))
    if total > 290:
        print("WARNING: over the 5-minute ceiling", file=sys.stderr)


asyncio.run(main())
