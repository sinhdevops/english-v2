# EngPath — backend / data layer

Personal English/IELTS learning web app, backend-and-data-layer only. **There is
no real UI in this repo yet** — `app/dev/page.tsx` is the one deliberate
exception (an unstyled page for exercising every server action). A future
agent builds the actual UI against the server actions and types documented
below; see "For the UI agent" at the end of this file.

Stack: Next.js 16 (App Router, Server Actions) + Supabase (Postgres + Auth +
Storage) + Google Gemini, wrapped behind one module (`lib/ai`) so the AI
provider can be swapped by editing a single file.

## Setup

1. `pnpm install`
2. Create a Supabase project (cloud), then copy `.env.example` to `.env.local`
   and fill in every value:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
     `SUPABASE_SERVICE_ROLE_KEY` — from the Supabase project's API settings.
   - `AI_API_KEY` — a Google Gemini API key. `AI_MODEL_CHEAP` /
     `AI_MODEL_SMART` default to `gemini-2.5-flash` / `gemini-2.5-pro`.
   - `APP_ACCESS_PASSWORD`, `APP_FIXED_USER_ID` — this is a single-user app
     with no real sign-in yet (see "No real Auth yet" below).
     `APP_FIXED_USER_ID` must be a real `auth.users` row's id (create one
     user via the Supabase dashboard's Auth panel, or `supabase auth`, then
     paste its id here) — every server action scopes its queries to this id.

   **`pnpm build` and `pnpm dev` require a real `.env.local` from this point
   on** — Next.js evaluates route/page modules during the build's "collecting
   page data" step, which reaches `lib/env.ts`'s eager env validation. This is
   normal Next.js behavior, not a workaround.

3. Apply the database schema:
   ```bash
   pnpm dlx supabase login
   pnpm dlx supabase link --project-ref <your-project-ref>
   pnpm dlx supabase db push
   pnpm db:types   # regenerates src/types/database.ts from the live schema
   ```
4. Seed sample content:
   ```bash
   pnpm seed:content
   ```
5. `pnpm dev`, then open `http://localhost:3000/dev` to exercise every server
   action.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `build` / `start` | Standard Next.js commands |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | `vitest run` |
| `pnpm db:types` | Regenerates `src/types/database.ts` from the linked Supabase project |
| `pnpm seed:content` | Validates `content/` and upserts it into Supabase (idempotent) |
| `pnpm audio:manifest` | Rebuilds `content/audio-manifest.json` and rewrites canonical `audioFile` paths into lesson JSON |
| `pnpm gen:audio` | Synthesizes missing mp3 into `public/audio/` via edge-tts (idempotent). See `scripts/gen-audio/README.md` |

## Folder structure & conventions

```
content/                  Lesson/level source JSON — validated against src/types/content.ts before seeding
supabase/migrations/      Hand-written SQL migrations (0001_init.sql: schema+RLS, 0002_storage.sql: recordings bucket)
scripts/seed-content.ts   Reads content/ -> validates -> upserts via the service-role client
src/
  app/
    api/health/route.ts   Trivial DB connectivity check
    dev/page.tsx           Unstyled action-testing page (the one UI exception)
  features/<domain>/
    actions.ts             "use server" — the API surface (Zod-validated in, Result<T> out)
    <pure-logic>.ts         DB-free logic with its own unit tests (sm2.ts, grader.ts, streak.ts)
  lib/
    ai/                     Gemini adapter: prompts.ts (15 typed prompts), registry.ts (kind->{tier,schema}),
                             index.ts (callAI), cache.ts (AiCacheStore interface + in-memory test impl),
                             store.ts (Supabase-backed impl), quota.ts
    supabase/
      client.ts             Browser client
      server.ts             RLS-scoped client (createClient) + getCurrentUserId()
      admin.ts               Service-role client — SCRIPTS ONLY, see below
    datetime.ts             Asia/Ho_Chi_Minh (fixed UTC+7) date helpers, shared by streak.ts and quota.ts
    env.ts                  Zod-validated env, split public/server
    errors.ts               Result<T>, AppError, ok/err/toResultAsync
  types/
    content.ts              Lesson/Block/Exercise/Level — Zod-first, the content authoring contract
    database.ts              Hand-authored to match the migrations; superseded by `pnpm db:types` once linked
```

**Conventions to preserve:**

- Every server action: `"use server"`, a Zod schema for its input, queries via
  `lib/supabase/server.ts`'s `createClient()` (RLS-scoped) — **never**
  `admin.ts`. Returns `Result<T>` (`{ ok: true, data } | { ok: false, error }`)
  via `toResultAsync`, never throws across the action boundary.
- `lib/supabase/admin.ts` (service-role, bypasses RLS) is imported **only** by
  `scripts/`. If you find yourself importing it from `features/**` or
  `app/**`, that's a bug — go through `server.ts` instead so RLS stays the
  single source of truth for access control.
- No `any`. Zod at every external-input boundary (server action args, AI
  responses, content JSON files).
- Features don't import each other directly; shared logic lives in `lib/`.

### No real Auth yet

`getCurrentUserId()` in `lib/supabase/server.ts` returns a fixed id from env —
there's no real Supabase Auth sign-in in this delivery (single-user app,
gated by `APP_ACCESS_PASSWORD` at the middleware level, not yet implemented).
When real Auth is wired up, only that one function needs to change (its
doc comment has the exact replacement code) — every action already calls it
rather than reading the user id itself.

### AI cost controls

`lib/ai/quota.ts` limits the three explicitly rate-limited features from the
product plan: essay grading (`grade_writing_task1`/`task2`, shared bucket,
2/day), speaking grading (3/day), and sentence fixes (10/day). Every other AI
kind is unlimited — quiz/flashcard/dictation/reading/cue-card generation,
vocab explanations, mistake analysis, and roleplay are either cheap, meant to
be cached at content-authoring time, or low-volume by nature.

Every AI call is cached in `ai_feedback_logs` keyed by
`sha256(kind + JSON.stringify(input))` — an identical call never hits Gemini
twice, and cache hits don't count against quota.

## For the UI agent

Every action below returns `Promise<Result<T>>` —
`{ ok: true, data: T } | { ok: false, error: { code: string, message: string } }`
(`src/lib/errors.ts`). Check `result.ok` before reading `result.data`.

| Feature | Action | Signature | Notes |
|---|---|---|---|
| `features/lessons` | `getDashboard` | `() => Promise<Result<DashboardData>>` | `{ todayLesson, dueFlashcardsCount, streak, level }` |
| | `getLesson` | `(id: string) => Promise<Result<Lesson>>` | `Lesson` from `types/content.ts` |
| `features/exercises` | `submitExercise` | `(exerciseId: string, answer: UserAnswer, wrongReason?: WrongReason) => Promise<Result<SubmitExerciseResult>>` | `UserAnswer`/`GradeResult` from `features/exercises/grader.ts`; `WrongReason` = `'dont_know_word' \| 'know_but_missed' \| 'trap' \| 'lost_focus'` |
| `features/flashcards` | `getDueFlashcards` | `() => Promise<Result<DueFlashcard[]>>` | |
| | `reviewFlashcard` | `(id: string, rating: ReviewRating) => Promise<Result<ReviewFlashcardResult>>` | `ReviewRating` from `features/flashcards/sm2.ts` = `'again' \| 'hard' \| 'good' \| 'easy'` |
| | `createFlashcard` | `(data: CreateFlashcardInput) => Promise<Result<CreatedFlashcard>>` | |
| `features/speaking` | `uploadRecording` | `(blob: Blob) => Promise<Result<UploadedRecording>>` | Uploads to the private `recordings` bucket |
| | `createSpeakingAttempt` | `(input: CreateSpeakingAttemptInput) => Promise<Result<{ attemptId: string }>>` | Call before `gradeSpeaking` |
| | `gradeSpeaking` | `(attemptId: string, transcript: string, part?: 1\|2\|3) => Promise<Result<GradeSpeakingOutput>>` | Never grades pronunciation — transcript only |
| `features/writing` | `gradeWriting` | `(submissionId: string) => Promise<Result<GradeWritingTask1Output \| GradeWritingTask2Output>>` | Full-essay tier only — the cheap per-sentence tier is `askTutor`'s `"fix"` mode |
| `features/tutor` | `askTutor` | `(input: AskTutorInput) => Promise<Result<AskTutorOutput>>` | `mode: 'explain' \| 'example' \| 'fix' \| 'test'` maps to the 4 AI-tutor quick actions |
| `features/mistakes` | `getMistakes` | `(filter?: GetMistakesFilter) => Promise<Result<MistakeNote[]>>` | |
| | `practiceMistake` | `(id: string, correct: boolean) => Promise<Result<PracticeMistakeResult>>` | 3 consecutive correct auto-resolves |
| `features/progress` | `getProgress` | `(range?: '7d'\|'30d'\|'90d'\|'all') => Promise<Result<ProgressLogEntry[]>>` | Raw rows — aggregate into charts client-side |
| | `logEvent` | `(event: string, value?: number, meta?: Record<string, unknown>) => Promise<Result<LogEventResult>>` | Drives the streak |
| `features/placement` | `runPlacement` | `(answers: PlacementAnswersInput) => Promise<Result<PlacementResult>>` | Answers are client-graded already (`{questionId, correct}` pairs) |

**Shared types worth knowing:**
- `src/types/content.ts` — `Lesson`, `Block` (8 variants: theory/vocab/grammar/listen/speak/write/quiz/realLifeTask), `Exercise` (5 variants: mcq/fill_blank/reorder/dictation/tfng), `Level`.
- `src/features/exercises/grader.ts` — `UserAnswer`, `GradeResult`, `WordDiff` (dictation's word-level correct/wrong/missing/extra diff).
- `src/lib/ai/prompts.ts` — every AI kind's output type (e.g. `GradeSpeakingOutput`, `GenerateQuizOutput`) if you need to render AI feedback.
