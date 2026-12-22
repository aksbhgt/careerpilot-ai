
-- Phase 4.3: atomically enforce per-user resume storage limits.

drop function if exists public.create_resume_run_with_limit(uuid, text, integer, text);

create or replace function public.create_resume_run_with_limit(
  p_user_id uuid,
  p_file_type text,
  p_page_count integer,
  p_resume_text text,
  p_original_filename text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_limit integer;
  v_count integer;
  v_resume_id uuid;
begin
  -- Serialize uploads belonging to the same user.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select coalesce(
    (select p.plan from public.profiles p where p.id = p_user_id),
    'free'
  )
  into v_plan;

  v_limit := case
    when v_plan = 'premium' then 50
    else 5
  end;

  select count(*)::integer
  into v_count
  from public.resume_runs r
  where r.user_id = p_user_id;

  if v_count >= v_limit then
    return jsonb_build_object(
      'created', false,
      'limit', v_limit
    );
  end if;

  insert into public.resume_runs (
    user_id, original_filename, file_type, page_count, status, resume_text
  )
  values (
    p_user_id, p_original_filename, p_file_type, p_page_count, 'extracted', p_resume_text
  )
  returning id into v_resume_id;

  return jsonb_build_object(
    'created', true,
    'id', v_resume_id,
    'limit', v_limit
  );
end;
$$;

-- Only the backend service-role client may call this function.
revoke all on function public.create_resume_run_with_limit(uuid, text, integer, text, text)
  from public, anon, authenticated;

grant execute on function public.create_resume_run_with_limit(uuid, text, integer, text, text)
  to service_role;
