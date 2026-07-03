#!/usr/bin/env python3
"""
Reads content/audio-manifest.json and synthesizes each entry to
public/audio/<file> with edge-tts, then re-encodes to 64 kbps mono mp3 with
ffmpeg to keep the repo light. Idempotent: existing files are skipped, so
re-running only fills in what's missing.

Usage:
    python scripts/gen-audio/generate.py              # all entries
    python scripts/gen-audio/generate.py --force      # regenerate everything
    python scripts/gen-audio/generate.py --lesson l1-d4   # only one lesson's files

Requires: pip install -r scripts/gen-audio/requirements.txt  (and ffmpeg on PATH)
"""
import argparse
import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import edge_tts

REPO_ROOT = Path(__file__).resolve().parents[2]
MANIFEST = REPO_ROOT / "content" / "audio-manifest.json"
AUDIO_DIR = REPO_ROOT / "public" / "audio"


def encode_64k_mono(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
         "-ac", "1", "-b:a", "64k", str(dest)],
        check=True,
    )


async def synth(text: str, voice: str, rate: str, dest: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "raw.mp3"
        communicate = edge_tts.Communicate(text, voice, rate=rate)
        await communicate.save(str(raw))
        encode_64k_mono(raw, dest)


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="regenerate even if file exists")
    parser.add_argument("--lesson", default=None, help="only files under this lesson id prefix")
    args = parser.parse_args()

    if shutil.which("ffmpeg") is None:
        print("ERROR: ffmpeg not found on PATH", file=sys.stderr)
        return 1
    if not MANIFEST.exists():
        print(f"ERROR: manifest not found at {MANIFEST} — run extract-audio-manifest first",
              file=sys.stderr)
        return 1

    entries = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if args.lesson:
        entries = [e for e in entries if e["file"].startswith(f"{args.lesson}/")]

    generated, skipped = 0, 0
    for entry in entries:
        dest = AUDIO_DIR / entry["file"]
        if dest.exists() and not args.force:
            skipped += 1
            continue
        print(f"  synth {entry['file']}  <- \"{entry['text'][:40]}\"")
        await synth(entry["text"], entry["voice"], entry["rate"], dest)
        generated += 1

    print(f"Done. generated={generated} skipped={skipped} total={len(entries)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
