-- EngPath initial schema.
-- Design: few tables, generous jsonb for volatile lesson content; numeric/
-- queryable fields get real columns. See plan §9 for the full rationale.
--
-- Two table groups:
--   * Content tables (levels, lessons, vocabularies, grammar_points,
--     exercises): seeded once from /content via scripts/seed-content.ts
--     using the service role key. Authenticated users get read-only access;
--     there is no insert/update/delete policy for them, and service_role
--     bypasses RLS entirely (Supabase default), so no extra grant is needed.
--   * User-data tables: every row carries user_id uuid referencing
--     auth.users, RLS restricts all access to auth.uid() = user_id.
--
-- id conventions: lessons.id matches the content JSON's Lesson.id
-- (e.g. "l1-d1"), globally unique by construction. exercises.id is
-- "<lessonId>:<blockLocalId>" (e.g. "l1-d1:e1") because an Exercise.id in
-- content JSON is only unique within its own lesson.

-- ============================================================================
-- Content tables
-- ============================================================================

create table levels (
  id integer primary key,
  name text not null,
  description text not null,
  order_num integer not null,
  unlock_criteria jsonb not null default '{}'::jsonb
);

create table lessons (
  id text primary key,
  level_id integer not null references levels (id),
  day_number integer not null,
  title text not null,
  type text not null default 'lesson',
  content jsonb not null
);

create table vocabularies (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  ipa text not null,
  meaning_vi text not null,
  meaning_en text not null,
  collocations jsonb not null default '[]'::jsonb,
  example text not null,
  audio_url text,
  tags text[] not null default '{}',
  level_id integer references levels (id),
  unique (word, level_id)
);

create table grammar_points (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  level_id integer references levels (id),
  explanation_md text not null,
  examples jsonb not null default '[]'::jsonb,
  common_mistakes jsonb not null default '[]'::jsonb,
  unique (title, level_id)
);

create table exercises (
  id text primary key,
  lesson_id text not null references lessons (id) on delete cascade,
  type text not null,
  question jsonb not null,
  answer jsonb not null,
  skill text not null
);

-- ============================================================================
-- User-data tables
-- ============================================================================

create table user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  current_level integer not null default 1,
  current_day integer not null default 1,
  daily_goal_minutes integer not null default 15,
  placement_result jsonb
);

create table user_exercise_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null references exercises (id) on delete cascade,
  is_correct boolean not null,
  user_answer jsonb not null,
  wrong_reason text,
  created_at timestamptz not null default now()
);

create table flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  vocab_id uuid references vocabularies (id),
  front text not null,
  back text not null,
  source text not null check (source in ('lesson', 'mistake', 'manual')),
  created_at timestamptz not null default now()
);

create table user_flashcard_reviews (
  flashcard_id uuid primary key references flashcards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ease real not null default 2.5,
  interval_days integer not null default 0,
  due_date date not null default current_date,
  last_result text
);

create table speaking_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  prompt_id text,
  prompt_text text not null,
  audio_url text,
  transcript text,
  ai_feedback jsonb,
  self_rating integer,
  created_at timestamptz not null default now()
);

create table writing_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_type text not null,
  prompt text not null,
  content text not null,
  revised_content text,
  ai_feedback jsonb,
  word_count integer not null,
  created_at timestamptz not null default now()
);

-- Merges listening_attempts + reading_attempts from the original spec.
create table practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill text not null,
  material_id text,
  score integer not null,
  total integer not null,
  detail jsonb,
  duration_sec integer,
  created_at timestamptz not null default now()
);

create table mistake_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill text not null,
  wrong text not null,
  correct text not null,
  reason text,
  source_ref jsonb,
  times_reviewed integer not null default 0,
  times_correct_streak integer not null default 0,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current integer not null default 0,
  longest integer not null default 0,
  last_active_date date
);

create table progress_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event text not null,
  value numeric,
  meta jsonb,
  created_at timestamptz not null default now()
);

-- AI response cache + quota tracking. user_id is nullable-free here since
-- every AI call is attributed to the single app user; kept for forward
-- compatibility with multi-user Auth.
create table ai_feedback_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  input_hash text not null,
  input text not null,
  output jsonb not null,
  tokens integer,
  created_at timestamptz not null default now(),
  unique (input_hash)
);

-- ============================================================================
-- Indexes
-- ============================================================================

create index idx_user_flashcard_reviews_due on user_flashcard_reviews (user_id, due_date);
create index idx_mistake_notes_unresolved on mistake_notes (user_id, resolved);
create index idx_progress_logs_user_time on progress_logs (user_id, created_at);
-- ai_feedback_logs.input_hash already has a unique index from the constraint above.

-- ============================================================================
-- Row Level Security
-- ============================================================================

alter table levels enable row level security;
alter table lessons enable row level security;
alter table vocabularies enable row level security;
alter table grammar_points enable row level security;
alter table exercises enable row level security;

create policy "content readable by authenticated" on levels
  for select to authenticated using (true);
create policy "content readable by authenticated" on lessons
  for select to authenticated using (true);
create policy "content readable by authenticated" on vocabularies
  for select to authenticated using (true);
create policy "content readable by authenticated" on grammar_points
  for select to authenticated using (true);
create policy "content readable by authenticated" on exercises
  for select to authenticated using (true);

alter table user_profiles enable row level security;
alter table user_exercise_results enable row level security;
alter table flashcards enable row level security;
alter table user_flashcard_reviews enable row level security;
alter table speaking_attempts enable row level security;
alter table writing_submissions enable row level security;
alter table practice_sessions enable row level security;
alter table mistake_notes enable row level security;
alter table streaks enable row level security;
alter table progress_logs enable row level security;
alter table ai_feedback_logs enable row level security;

create policy "own rows only" on user_profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on user_exercise_results
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on flashcards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on user_flashcard_reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on speaking_attempts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on writing_submissions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on practice_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on mistake_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on streaks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on progress_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on ai_feedback_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
