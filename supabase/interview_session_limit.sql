-- Phase 5.3: atomically enforce the saved interview-session cap.
-- Count and insert run in one transaction under a per-user advisory lock,
-- so concurrent creates cannot exceed the cap.

create or replace function public.create_interview_session_with_limit(
  p_user_id uuid,
  p_target_role text,
  p_level text,
  p_focus text,
  p_resume_id uuid,
  p_question_count integer,
  p_questions jsonb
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
  v_row public.interview_sessions;
begin
  -- Same lock key scheme as the resume limit; serializes creates per user.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  -- Defense in depth: the linked resume must belong to this user.
  if p_resume_id is not null and not exists (
    select 1
    from public.resume_runs r
    where r.id = p_resume_id
      and r.user_id = p_user_id
  ) then
    raise exception 'Resume not found';
  end if;

  select coalesce(
    (select p.plan from public.profiles p where p.id = p_user_id),
    'free'
  )
  into v_plan;

  v_limit := case
    when v_plan = 'premium' then 100
    else 20
  end;

  select count(*)::integer
  into v_count
  from public.interview_sessions s
  where s.user_id = p_user_id;

  if v_count >= v_limit then
    return jsonb_build_object('created', false, 'limit', v_limit);
  end if;

  insert into public.interview_sessions (
    user_id, target_role, level, focus, resume_id,
    question_count, questions, status
  )
  values (
    p_user_id, p_target_role, p_level, p_focus, p_resume_id,
    p_question_count, p_questions, 'in_progress'
  )
  returning * into v_row;

  return jsonb_build_object(
    'created', true,
    'limit', v_limit,
    'row', jsonb_build_object(
      'id', v_row.id,
      'target_role', v_row.target_role,
      'level', v_row.level,
      'focus', v_row.focus,
      'status', v_row.status,
      'question_count', v_row.question_count,
      'overall_score', v_row.overall_score,
      'resume_id', v_row.resume_id,
      'created_at', v_row.created_at,
      'completed_at', v_row.completed_at
    )
  );
end;
$$;

-- Only the backend service-role client may call this function.
revoke all on function public.create_interview_session_with_limit(
  uuid, text, text, text, uuid, integer, jsonb
) from public, anon, authenticated;

grant execute on function public.create_interview_session_with_limit(
  uuid, text, text, text, uuid, integer, jsonb
) to service_role;
