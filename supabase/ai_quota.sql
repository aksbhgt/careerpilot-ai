-- Phase 5.1: atomic daily AI-usage reservation.
-- Safe to run more than once. It aborts with a clear message if the base
-- schema is missing, and never touches rows other than usage_log kind rules.

do $$
begin
  if to_regclass('public.usage_log') is null then
    raise exception 'ai_quota: public.usage_log is missing. Apply supabase/schema.sql first.';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception 'ai_quota: public.profiles is missing. Apply supabase/schema.sql first.';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'usage_log'
        and column_name in ('id', 'user_id', 'kind', 'created_at')) <> 4 then
    raise exception 'ai_quota: public.usage_log does not have the expected columns (id, user_id, kind, created_at).';
  end if;
end
$$;

-- Allow the two new kinds. Any existing check on "kind" is replaced.
do $$
declare
  r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.usage_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.usage_log drop constraint %I', r.conname);
  end loop;

  alter table public.usage_log
    add constraint usage_log_kind_check
    check (kind in ('analyze', 'improve', 'interview',
                    'interview_generate', 'interview_evaluate'));
exception
  when check_violation then
    raise exception 'ai_quota: usage_log has rows with an unexpected kind. Nothing was changed.';
end
$$;

-- Counting today's rows needs (user_id, kind, created_at). Create it only if
-- no existing index already starts with those columns.
do $$
begin
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'usage_log'
      and indexdef ilike '%(user_id, kind, created_at%'
  ) then
    create index usage_log_user_kind_created_idx
      on public.usage_log (user_id, kind, created_at desc);
  end if;
end
$$;

-- Users must never read or write usage rows. Only the backend (service_role).
alter table public.usage_log enable row level security;
revoke all on public.usage_log from anon, authenticated;
grant all on public.usage_log to service_role;

-- Reserve one unit of today's quota. The day resets at midnight IST.
-- The advisory lock serialises requests for the same user and kind, so
-- concurrent requests cannot both pass the limit check.
create or replace function public.reserve_ai_usage(
  p_user_id uuid,
  p_kind text,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_used integer;
  v_id bigint;
begin
  if p_kind not in ('interview_generate', 'interview_evaluate', 'analyze', 'improve') then
    raise exception 'invalid usage kind';
  end if;
  if p_limit is null or p_limit < 0 then
    raise exception 'invalid limit';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || p_kind, 0)
  );

  v_start := pg_catalog.date_trunc(
    'day', pg_catalog.now() at time zone 'Asia/Kolkata'
  ) at time zone 'Asia/Kolkata';

  select count(*)::integer into v_used
  from public.usage_log u
  where u.user_id = p_user_id
    and u.kind = p_kind
    and u.created_at >= v_start;

  if v_used >= p_limit then
    return jsonb_build_object(
      'reserved', false,
      'limit', p_limit,
      'used', v_used,
      'resets_at', v_start + interval '1 day'
    );
  end if;

  insert into public.usage_log (user_id, kind)
  values (p_user_id, p_kind)
  returning id into v_id;

  return jsonb_build_object(
    'reserved', true,
    'id', v_id,
    'limit', p_limit,
    'used', v_used + 1,
    'resets_at', v_start + interval '1 day'
  );
end;
$$;

-- Give a reservation back when the AI call produced no usable result.
create or replace function public.release_ai_usage(
  p_user_id uuid,
  p_id bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.usage_log
  where id = p_id
    and user_id = p_user_id
    and kind in ('interview_generate', 'interview_evaluate', 'analyze', 'improve');
  return found;
end;
$$;

revoke all on function public.reserve_ai_usage(uuid, text, integer)
  from public, anon, authenticated;
revoke all on function public.release_ai_usage(uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.reserve_ai_usage(uuid, text, integer) to service_role;
grant execute on function public.release_ai_usage(uuid, bigint) to service_role;

-- Final check: abort the whole migration if users could reach any of this.
do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      if pg_catalog.has_function_privilege(v_role, 'public.reserve_ai_usage(uuid,text,integer)', 'execute')
         or pg_catalog.has_function_privilege(v_role, 'public.release_ai_usage(uuid,bigint)', 'execute')
         or pg_catalog.has_table_privilege(v_role, 'public.usage_log', 'select,insert,update,delete') then
        raise exception 'ai_quota: role % can still reach usage_log or the quota functions.', v_role;
      end if;
    end if;
  end loop;
end
$$;
