-- ============================================================================
-- Benkyo Nakama (勉強仲間) — Supabase PostgreSQL Schema & Migrations
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.
-- Follows Postgres/Supabase best practices:
--   - RLS enabled on every user-owned table
--   - `(select auth.uid())` wrapped for cached per-statement evaluation
--   - Foreign key columns explicitly indexed
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Users / Profiles (extends auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  preferences jsonb not null default '{
    "theme": "system",
    "explanationLanguage": "en",
    "autoDetectLanguage": true,
    "furiganaEnabled": true,
    "voiceOutputEnabled": false,
    "speakingSpeed": 1.0,
    "voiceName": "",
    "correctionIntensity": "balanced",
    "vocabularyDifficulty": "adaptive",
    "preferredTopics": ["Daily life", "Work", "Food", "Travel", "Movies"],
    "learningObjectives": ["Speaking fluency", "Natural conversation"],
    "onboardingCompleted": false
  }'::jsonb,
  estimated_level text not null default 'N5' check (estimated_level in ('N5', 'N4', 'N3', 'N2', 'N1')),
  proficiency_profile jsonb not null default '{
    "strengths": [],
    "areasForImprovement": [],
    "recommendedFocus": [],
    "scores": {
      "vocabulary": 0,
      "grammar": 0,
      "fluency": 0,
      "politeness": 0
    },
    "lastAssessedAt": null
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users enable row level security;

create policy "users_select_own" on public.users
  for select to authenticated using ((select auth.uid()) = id);
create policy "users_insert_own" on public.users
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "users_update_own" on public.users
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "users_delete_own" on public.users
  for delete to authenticated using ((select auth.uid()) = id);

-- 2. Conversations
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null default 'Speaking Session',
  conversation_mode text not null default 'learning' check (conversation_mode in ('learning', 'rapid')),
  topic text,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists conversations_user_id_idx on public.conversations (user_id);
create index if not exists conversations_started_at_idx on public.conversations (user_id, started_at desc);

alter table public.conversations enable row level security;
create policy "conversations_user_all" on public.conversations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Conversation Messages
create table if not exists public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  speaker text not null check (speaker in ('user', 'assistant')),
  original_text text not null,
  detected_language text not null default 'ja',
  furigana_segments jsonb,
  corrected_text text,
  correction_explanation text,
  mistake_category text,
  translation text,
  notes jsonb,
  timestamp timestamptz not null default now()
);

create index if not exists conv_messages_conversation_id_idx on public.conversation_messages (conversation_id, timestamp asc);
create index if not exists conv_messages_user_id_idx on public.conversation_messages (user_id);

alter table public.conversation_messages enable row level security;
create policy "conv_messages_user_all" on public.conversation_messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Vocabulary
create table if not exists public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  word text not null,
  base_form text not null,
  reading text not null,
  meaning text not null,
  detailed_meaning text,
  part_of_speech text not null default 'noun',
  jlpt_level text check (jlpt_level in ('N5', 'N4', 'N3', 'N2', 'N1') or jlpt_level is null),
  familiarity_status text not null default 'new' check (familiarity_status in ('new', 'known', 'active', 'needs_revision', 'misunderstood')),
  encounter_count integer not null default 1 check (encounter_count >= 1),
  correct_use_count integer not null default 0 check (correct_use_count >= 0),
  mistake_count integer not null default 0 check (mistake_count >= 0),
  details jsonb,
  first_encountered timestamptz not null default now(),
  last_encountered timestamptz not null default now(),
  unique (user_id, base_form)
);

create index if not exists vocabulary_user_id_idx on public.vocabulary (user_id);
create index if not exists vocabulary_status_idx on public.vocabulary (user_id, familiarity_status);
create index if not exists vocabulary_last_enc_idx on public.vocabulary (user_id, last_encountered desc);

alter table public.vocabulary enable row level security;
create policy "vocabulary_user_all" on public.vocabulary
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Vocabulary Context Occurrences
create table if not exists public.vocabulary_context (
  id uuid primary key default gen_random_uuid(),
  vocabulary_id uuid not null references public.vocabulary(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  sentence text not null,
  translation text,
  context_label text,
  used_correctly boolean,
  created_at timestamptz not null default now()
);

create index if not exists vocab_context_vocab_id_idx on public.vocabulary_context (vocabulary_id);
create index if not exists vocab_context_user_id_idx on public.vocabulary_context (user_id);
create index if not exists vocab_context_conv_id_idx on public.vocabulary_context (conversation_id);

alter table public.vocabulary_context enable row level security;
create policy "vocab_context_user_all" on public.vocabulary_context
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 6. Kanji Reference Table (shared read-only catalog)
create table if not exists public.kanji (
  id uuid primary key default gen_random_uuid(),
  character text not null unique,
  meaning text not null,
  onyomi text[] not null default '{}',
  kunyomi text[] not null default '{}',
  radical text,
  stroke_count integer,
  jlpt_level text check (jlpt_level in ('N5', 'N4', 'N3', 'N2', 'N1') or jlpt_level is null),
  reading_notes text,
  common_words jsonb not null default '[]'::jsonb,
  example_sentences jsonb not null default '[]'::jsonb
);

alter table public.kanji enable row level security;
create policy "kanji_public_read" on public.kanji for select to authenticated using (true);

-- 7. User Kanji Progress
create table if not exists public.user_kanji (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kanji_char text not null,
  familiarity_status text not null default 'learning' check (familiarity_status in ('learning', 'known', 'needs_revision')),
  encounter_count integer not null default 1,
  revision_history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, kanji_char)
);

create index if not exists user_kanji_user_id_idx on public.user_kanji (user_id);

alter table public.user_kanji enable row level security;
create policy "user_kanji_user_all" on public.user_kanji
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 8. Grammar Analysis
create table if not exists public.grammar_analysis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  original_sentence text not null,
  corrected_sentence text not null,
  mistake_category text not null default 'general',
  explanation text not null,
  translation text,
  severity text not null default 'moderate' check (severity in ('minor', 'moderate', 'major')),
  created_at timestamptz not null default now()
);

create index if not exists grammar_user_id_idx on public.grammar_analysis (user_id, created_at desc);
create index if not exists grammar_conv_id_idx on public.grammar_analysis (conversation_id);
create index if not exists grammar_category_idx on public.grammar_analysis (user_id, mistake_category);

alter table public.grammar_analysis enable row level security;
create policy "grammar_user_all" on public.grammar_analysis
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 9. User Progress Metrics
create table if not exists public.user_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  metric text not null,
  value numeric not null,
  metadata jsonb,
  recorded_at timestamptz not null default now()
);

create index if not exists user_progress_user_metric_idx on public.user_progress (user_id, metric, recorded_at desc);

alter table public.user_progress enable row level security;
create policy "user_progress_user_all" on public.user_progress
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 10. Resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  file_name text not null,
  file_path text not null,
  mime_type text not null,
  raw_text text not null,
  extracted_profile jsonb not null default '{}'::jsonb,
  extraction_status text not null default 'raw_only' check (extraction_status in ('raw_only', 'ai_extracted', 'reviewed')),
  target_role text,
  company_info text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists resumes_user_id_idx on public.resumes (user_id, created_at desc);

alter table public.resumes enable row level security;
create policy "resumes_user_all" on public.resumes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 11. Mock Interviews
create table if not exists public.mock_interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  interview_type text not null check (interview_type in (
    'general', 'hr', 'technical', 'self_introduction',
    'project_explanation', 'behavioral', 'workplace_etiquette', 'advanced_n2_n1'
  )),
  target_role text,
  company_info text,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  performance_score numeric,
  estimated_level text,
  transcript jsonb not null default '[]'::jsonb,
  feedback jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists mock_interviews_user_id_idx on public.mock_interviews (user_id, created_at desc);
create index if not exists mock_interviews_resume_id_idx on public.mock_interviews (resume_id);

alter table public.mock_interviews enable row level security;
create policy "mock_interviews_user_all" on public.mock_interviews
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Private storage bucket for uploaded resumes
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do nothing;

create policy "resumes_storage_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "resumes_storage_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "resumes_storage_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Trigger to auto-create profile row on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
