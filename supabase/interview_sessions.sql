-- Phase 5.1: extend interview_sessions for generated questions and feedback.
-- Safe to run more than once. Existing rows and constraints are left alone.

do $$
begin
  if to_regclass('public.interview_sessions') is null then
    raise exception 'interview_sessions: table is missing. Apply supabase/schema.sql first.';
  end if;
  if to_regclass('public.resume_runs') is null then
    raise exception 'interview_sessions: public.resume_runs is missing. Apply supabase/schema.sql first.';
  end if;
end
$$;

alter table public.interview_sessions
  add column if not exists status         text not null default 'in_progress',
  add column if not exists level          text,
  add column if not exists focus          text,
  add column if not exists resume_id      uuid references public.resume_runs(id) on delete set null,
  add column if not exists question_count integer,
  add column if not exists overall_score  numeric(3,1),
  add column if not exists updated_at     timestamptz not null default now(),
  add column if not exists completed_at   timestamptz;

create index if not exists interview_sessions_resume_id_idx
  on public.interview_sessions (resume_id);

do $$
declare
  t constant regclass := 'public.interview_sessions'::regclass;
begin
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_status_check') then
    alter table public.interview_sessions add constraint interview_sessions_status_check
      check (status in ('in_progress', 'completed'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_level_check') then
    alter table public.interview_sessions add constraint interview_sessions_level_check
      check (level is null or level in ('intern', 'fresher', 'junior'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_focus_check') then
    alter table public.interview_sessions add constraint interview_sessions_focus_check
      check (focus is null or focus in ('technical', 'hr', 'mixed'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_question_count_check') then
    alter table public.interview_sessions add constraint interview_sessions_question_count_check
      check (question_count is null or question_count between 1 and 15);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_score_check') then
    alter table public.interview_sessions add constraint interview_sessions_score_check
      check (overall_score is null or overall_score between 0 and 10);
  end if;
  -- NOT VALID: applies to new rows only, so older rows can never block this migration.
  if not exists (select 1 from pg_constraint where conrelid = t and conname = 'interview_sessions_role_check') then
    alter table public.interview_sessions add constraint interview_sessions_role_check
      check (char_length(btrim(target_role)) between 2 and 100) not valid;
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'interview_sessions'
      and indexdef ilike '%(user_id, created_at%'
  ) then
    create index interview_sessions_user_created_idx
      on public.interview_sessions (user_id, created_at desc);
  end if;
end
$$;

-- Users may read and delete their own sessions. Only the backend writes.
alter table public.interview_sessions enable row level security;
revoke all on public.interview_sessions from anon, authenticated;
grant select, delete on public.interview_sessions to authenticated;
grant all on public.interview_sessions to service_role;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role)
       and pg_catalog.has_table_privilege(v_role, 'public.interview_sessions', 'insert,update') then
      raise exception 'interview_sessions: role % can still write to the table.', v_role;
    end if;
  end loop;
end
$$;
