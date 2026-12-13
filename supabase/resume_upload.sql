-- Phase 4.1b: support resume uploads before analysis.
-- Safe to run more than once.

alter table public.resume_runs
  alter column target_role drop not null,
  alter column content_hash drop not null;

alter table public.resume_runs
  add column if not exists file_type text
    check (file_type in ('pdf', 'docx')),
  add column if not exists page_count integer,
  add column if not exists status text not null default 'extracted';
