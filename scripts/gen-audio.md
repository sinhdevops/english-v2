# Generating lesson audio (edge-tts)

The sample lessons in `content/lessons/*.json` reference audio files that don't exist
yet (e.g. `/audio/l1-d1/hello.mp3`). Per plan §8/§13, audio is generated **once at
content-authoring time** with `edge-tts` (free, natural-sounding voices) and committed
as static files — never generated at runtime.

This is **not run** as part of this delivery; it's documented here for whenever content
authoring resumes.

## Setup

```bash
pip install edge-tts
edge-tts --list-voices | grep en-US   # pick a voice, e.g. en-US-AriaNeural
```

## Generating one file

```bash
edge-tts --voice en-US-AriaNeural --text "Hello, nice to meet you." --write-media public/audio/l1-d1/hello.mp3
```

## Batch script sketch

For each lesson JSON, collect every `audioFile` path referenced in `vocab` items and
`listen`/`dictation` blocks, then generate each with edge-tts and place under
`public/audio/...` (mirroring the referenced path). A minimal batch runner:

```bash
#!/usr/bin/env bash
set -euo pipefail
VOICE="en-US-AriaNeural"

gen() {
  local text="$1" out="$2"
  mkdir -p "$(dirname "$out")"
  edge-tts --voice "$VOICE" --text "$text" --write-media "$out"
}

# Example calls — extend by reading content/lessons/*.json and iterating
# every vocab item's `word`/`example` and every listen/dictation block's
# `transcript`/`answer`.
gen "Hello, how are you?" "public/audio/l1-d1/hello.mp3"
```

## Convention

- Path in content JSON: `/audio/{lessonId}/{name}.mp3` → file lives at `public/audio/{lessonId}/{name}.mp3`.
- 64kbps mono mp3 keeps Supabase Storage usage low if audio is later moved there (currently served from `public/`, no Storage cost).
- Re-run per lesson only when that lesson's script text changes — no need to regenerate everything.
