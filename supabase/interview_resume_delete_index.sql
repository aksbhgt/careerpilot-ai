-- Apply to existing projects after interview_sessions.sql.
-- Speeds up the ON DELETE SET NULL lookup when a resume is deleted.
create index if not exists interview_sessions_resume_id_idx
  on public.interview_sessions (resume_id);
