-- Apply after supabase/schema.sql. This records signup consent with a database timestamp.

create table if not exists public.legal_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  policy_version text not null,
  age_over_18 boolean not null check (age_over_18),
  terms_accepted boolean not null check (terms_accepted),
  privacy_acknowledged boolean not null check (privacy_acknowledged),
  accepted_at timestamptz not null default pg_catalog.clock_timestamp()
);

alter table public.legal_consents enable row level security;
revoke all on public.legal_consents from anon, authenticated;
grant all on public.legal_consents to service_role;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_policy_version text := new.raw_user_meta_data ->> 'legal_policy_version';
begin
  if new.raw_user_meta_data ->> 'age_over_18' is distinct from 'true'
     or new.raw_user_meta_data ->> 'terms_accepted' is distinct from 'true'
     or new.raw_user_meta_data ->> 'privacy_acknowledged' is distinct from 'true'
     or v_policy_version is distinct from '2026-12-18' then
    raise exception 'Required signup consent is missing or invalid';
  end if;

  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');

  insert into public.legal_consents (
    user_id,
    policy_version,
    age_over_18,
    terms_accepted,
    privacy_acknowledged
  )
  values (new.id, v_policy_version, true, true, true);

  return new;
end;
$$;
