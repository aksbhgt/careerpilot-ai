-- Apply to existing projects after the profiles table has been created.
alter table public.profiles
  add column if not exists interested_job_role text;

grant update (interested_job_role) on public.profiles to authenticated;
