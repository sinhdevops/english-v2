# Audio generation pipeline

Lesson audio is generated once from content JSON with [edge-tts](https://github.com/rany2/edge-tts)
(free, natural voices) and committed as static mp3 under `public/audio/` — never
generated at runtime.

## One-time setup

```bash
pip install -r scripts/gen-audio/requirements.txt   # edge-tts
# ffmpeg must also be on PATH (used to encode 64 kbps mono mp3)
```

## Two-step flow

```bash
# 1. Rebuild the manifest from content/lessons/*.json AND rewrite each lesson's
#    audioFile fields to their canonical path (source of truth). Idempotent.
pnpm audio:manifest

# 2. Synthesize any missing mp3 into public/audio/. Idempotent (skips existing).
pnpm gen:audio                      # all
python scripts/gen-audio/generate.py --lesson l1-d4   # one lesson
python scripts/gen-audio/generate.py --force          # regenerate everything
```

## Conventions

- File path: `public/audio/{lessonId}/{blockIndex}-{kind}-{slug}.mp3`, referenced
  from lesson JSON as `/audio/{...}`.
- Voice: `en-US-AriaNeural` (primary). `en-GB-RyanNeural` is reserved for a
  second dialogue speaker — no current block type is tagged as dialogue.
- Rate: `-15%` for Level 1 (slower for beginners); `+0%` otherwise. Set in
  `scripts/extract-audio-manifest.ts` (`RATE_BY_LEVEL`).
- Only the three schema-backed `audioFile` slots get audio: vocab word, listen
  transcript, dictation answer. Vocab `example` / speak `sampleAnswer` have no
  schema field to reference a file, so they are intentionally skipped.
- `pnpm seed:content` warns (does not fail) for any `audioFile` missing on disk.
