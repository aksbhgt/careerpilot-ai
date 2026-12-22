-- ========== TABLES ==========

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  course      text,                                  -- BCA, BTech, etc. (free text from a dropdown)
  interested_job_role text,
  plan        text not null default 'free' check (plan in ('free', 'premium')),
  created_at  timestamptz not null default now()
);

create table public.resume_runs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  original_filename text,
  target_role   text,
  resume_text   text not null,
  content_hash  text,                                -- sha256 of text+role, added during analysis
  file_type     text check (file_type in ('pdf', 'docx')),
  page_count    integer,
  status        text not null default 'extracted',
  ats_score     int check (ats_score between 0 and 100),
  analysis      jsonb,
  improved      jsonb,
  created_at    timestamptz not null default now()
);
create index resume_runs_user_created_idx on public.resume_runs (user_id, created_at desc);
create index resume_runs_user_hash_idx    on public.resume_runs (user_id, content_hash);

create table public.interview_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  target_role  text not null,
  mode         text not null default 'practice' check (mode in ('practice', 'mock')),
  questions    jsonb,
  transcript   jsonb,
  created_at   timestamptz not null default now()
);
create index interview_sessions_user_created_idx on public.interview_sessions (user_id, created_at desc);

create table public.usage_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('analyze', 'improve', 'interview')),
  created_at  timestamptz not null default now()
);
create index usage_log_user_kind_idx on public.usage_log (user_id, kind, created_at desc);

-- ========== AUTO-CREATE PROFILE ON SIGNUP ==========

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ========== ROW LEVEL SECURITY ==========

alter table public.profiles           enable row level security;
alter table public.resume_runs        enable row level security;
alter table public.interview_sessions enable row level security;
alter table public.usage_log          enable row level security;

create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "resume_runs: read own" on public.resume_runs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "resume_runs: delete own" on public.resume_runs
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "interview_sessions: read own" on public.interview_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "interview_sessions: delete own" on public.interview_sessions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- usage_log: no policies for users at all (backend only)

-- ========== GRANTS ==========
-- Logged-in users can read their data and delete resumes/sessions.
-- All inserts and AI results are written by the backend only.

revoke all on public.profiles, public.resume_runs, public.interview_sessions, public.usage_log
  from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, course, interested_job_role) on public.profiles to authenticated;   -- NOT plan
grant select, delete on public.resume_runs, public.interview_sessions to authenticated;

grant all on public.profiles, public.resume_runs, public.interview_sessions, public.usage_log
  to service_role;
grant usage, select on all sequences in schema public to service_role;