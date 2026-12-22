-- Release blocker fix:
-- 1) Add an 8-arg overload for interview session creation that persists transcript
--    atomically in the same transaction as the existing 7-arg create function.
-- 2) Add an atomic delete function so in-progress cancellation cannot race with completion.

create or replace function public.create_interview_session_with_limit(
  p_user_id uuid,
  p_target_role text,
  p_level text,
  p_focus text,
  p_resume_id uuid,
  p_question_count integer,
  p_questions jsonb,
  p_transcript jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_session_id uuid;
  v_updated integer;
begin
  v_result := public.create_interview_session_with_limit(
    p_user_id,
    p_target_role,
    p_level,
    p_focus,
    p_resume_id,
    p_question_count,
    p_questions
  );

  if coalesce((v_result ->> 'created')::boolean, false) is not true then
    return v_result;
  end if;

  v_session_id := nullif(v_result #>> '{row,id}', '')::uuid;
  if v_session_id is null then
    raise exception 'Interview session create result missing session id';
  end if;

  update public.interview_sessions
  set transcript = p_transcript
  where id = v_session_id
    and user_id = p_user_id;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'Interview session transcript update affected % rows', v_updated;
  end if;

  return v_result;
end;
$$;

revoke all on function public.create_interview_session_with_limit(
  uuid, text, text, text, uuid, integer, jsonb, jsonb
) from public, anon, authenticated;

grant execute on function public.create_interview_session_with_limit(
  uuid, text, text, text, uuid, integer, jsonb, jsonb
) to service_role;


-- Atomic cancel/delete: only an owned in-progress session can be deleted.
-- Prevents a read-then-delete race from deleting a session that completed.
create or replace function public.delete_interview_session_if_in_progress(
  p_user_id uuid,
  p_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select s.status
  into v_status
  from public.interview_sessions s
  where s.id = p_session_id
    and s.user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_status = 'completed' then
    return jsonb_build_object('status', 'completed');
  end if;

  delete from public.interview_sessions s
  where s.id = p_session_id
    and s.user_id = p_user_id
    and s.status = 'in_progress';

  if not found then
    -- Defensive: status changed unexpectedly between select and delete.
    return jsonb_build_object('status', 'conflict');
  end if;

  return jsonb_build_object('status', 'deleted');
end;
$$;

revoke all on function public.delete_interview_session_if_in_progress(
  uuid, uuid
) from public, anon, authenticated;

grant execute on function public.delete_interview_session_if_in_progress(
  uuid, uuid
) to service_role;
