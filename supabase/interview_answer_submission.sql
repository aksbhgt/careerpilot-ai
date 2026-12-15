-- Phase 5.4: secure interview answer claims and atomic finalization.

create table if not exists public.interview_answer_claims (
  session_id uuid not null references public.interview_sessions(id) on delete cascade,
  question_index integer not null check (question_index >= 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_token uuid not null unique,
  created_at timestamptz not null default now(),
  primary key (session_id, question_index)
);

alter table public.interview_answer_claims enable row level security;
revoke all on public.interview_answer_claims from public, anon, authenticated;
grant all on public.interview_answer_claims to service_role;

-- Claim one unanswered question. Stale claims expire after 15 minutes.
create or replace function public.claim_interview_answer(
  p_user_id uuid,
  p_session_id uuid,
  p_question_index integer,
  p_claim_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.interview_sessions;
  v_answers jsonb;
  v_key text;
begin
  select * into v_session
  from public.interview_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_session.status <> 'in_progress' then
    return jsonb_build_object('status', 'session_closed');
  end if;

  if jsonb_typeof(v_session.questions) is distinct from 'array' then
    return jsonb_build_object('status', 'invalid_session_data');
  end if;

  if v_session.question_count is null
     or v_session.question_count < 1
     or v_session.question_count > 15
     or v_session.question_count <> jsonb_array_length(v_session.questions) then
    return jsonb_build_object('status', 'invalid_session_data');
  end if;

  if p_question_index is null
     or p_question_index < 0
     or p_question_index >= jsonb_array_length(v_session.questions) then
    return jsonb_build_object('status', 'invalid_question');
  end if;

  if jsonb_typeof(v_session.questions->p_question_index) is distinct from 'object'
     or length(btrim(coalesce(
          v_session.questions->p_question_index->>'text', ''
        ))) = 0 then
    return jsonb_build_object('status', 'invalid_session_data');
  end if;

  if jsonb_typeof(coalesce(v_session.transcript, '{}'::jsonb)) <> 'object' then
    return jsonb_build_object('status', 'invalid_session_data');
  end if;

  v_answers := coalesce(v_session.transcript->'answers', '{}'::jsonb);

  if jsonb_typeof(v_answers) <> 'object' then
    return jsonb_build_object('status', 'invalid_session_data');
  end if;

  v_key := p_question_index::text;

  if v_answers ? v_key then
    return jsonb_build_object('status', 'already_answered');
  end if;

  delete from public.interview_answer_claims
  where session_id = p_session_id
    and question_index = p_question_index
    and created_at < now() - interval '15 minutes';

  insert into public.interview_answer_claims (
    session_id, question_index, user_id, claim_token
  )
  values (
    p_session_id, p_question_index, p_user_id, p_claim_token
  )
  on conflict (session_id, question_index) do nothing;

  if not found then
    return jsonb_build_object('status', 'already_submitting');
  end if;

  return jsonb_build_object(
    'status', 'claimed',
    'role', v_session.target_role,
    'question', v_session.questions->p_question_index->>'text',
    'hint', v_session.questions->p_question_index->>'hint'
  );
end;
$$;

-- Persist answer, evaluation, score and completion atomically.
create or replace function public.finalize_interview_answer(
  p_user_id uuid,
  p_session_id uuid,
  p_question_index integer,
  p_claim_token uuid,
  p_answer text,
  p_evaluation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.interview_sessions;
  v_answers jsonb;
  v_transcript jsonb;
  v_question_total integer;
  v_count integer;
  v_score numeric(3,1);
  v_completed boolean;
  v_now timestamptz := now();
begin
  select * into v_session
  from public.interview_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_session.status <> 'in_progress' then
    return jsonb_build_object('status', 'session_closed');
  end if;

  if not exists (
    select 1
    from public.interview_answer_claims c
    where c.session_id = p_session_id
      and c.question_index = p_question_index
      and c.user_id = p_user_id
      and c.claim_token = p_claim_token
      and c.created_at >= now() - interval '15 minutes'
  ) then
    return jsonb_build_object('status', 'claim_expired');
  end if;

  if jsonb_typeof(v_session.questions) is distinct from 'array'
     or jsonb_typeof(coalesce(v_session.transcript, '{}'::jsonb)) <> 'object' then
    raise exception 'invalid interview session data';
  end if;

  if p_question_index is null
     or p_question_index < 0
     or p_question_index >= jsonb_array_length(v_session.questions) then
    raise exception 'invalid interview question index';
  end if;

  if jsonb_typeof(v_session.questions->p_question_index) is distinct from 'object'
     or length(btrim(coalesce(
          v_session.questions->p_question_index->>'text', ''
        ))) = 0 then
    raise exception 'invalid interview question data';
  end if;

  v_question_total := jsonb_array_length(v_session.questions);

  if v_question_total < 1
     or v_question_total > 15
     or v_session.question_count is distinct from v_question_total then
    raise exception 'interview question count mismatch';
  end if;

  if p_answer is null
     or length(btrim(p_answer)) = 0
     or length(p_answer) > 2000
     or jsonb_typeof(p_evaluation) is distinct from 'object'
     or coalesce(p_evaluation->>'score', '') !~ '^(10|[0-9])$' then
    raise exception 'invalid answer finalization payload';
  end if;

  v_answers := coalesce(v_session.transcript->'answers', '{}'::jsonb);

  if jsonb_typeof(v_answers) <> 'object' then
    raise exception 'invalid interview answer data';
  end if;

  if v_answers ? p_question_index::text then
    delete from public.interview_answer_claims
    where session_id = p_session_id
      and question_index = p_question_index
      and user_id = p_user_id
      and claim_token = p_claim_token;

    return jsonb_build_object('status', 'already_answered');
  end if;

  v_answers := v_answers || jsonb_build_object(
    p_question_index::text,
    jsonb_build_object(
      'answer', p_answer,
      'evaluation', p_evaluation,
      'answered_at', v_now
    )
  );

  -- Count only valid, in-range question indexes with valid evaluations.
  select
    count(*)::integer,
    round(avg(
      case
        when coalesce(entry.value->'evaluation'->>'score', '') ~ '^(10|[0-9])$'
        then (entry.value->'evaluation'->>'score')::numeric
        else null
      end
    ), 1)
  into v_count, v_score
  from jsonb_each(v_answers) as entry
  where entry.key = any (
      array(
        select generate_series(0, v_question_total - 1)::text
      )
    )
    and jsonb_typeof(entry.value) = 'object'
    and length(btrim(coalesce(entry.value->>'answer', ''))) > 0
    and jsonb_typeof(entry.value->'evaluation') = 'object'
    and coalesce(entry.value->'evaluation'->>'score', '') ~ '^(10|[0-9])$';

  v_completed := v_count = v_question_total;

  v_transcript := coalesce(v_session.transcript, '{}'::jsonb)
    || jsonb_build_object('answers', v_answers);

  update public.interview_sessions
  set transcript = v_transcript,
      overall_score = case when v_completed then v_score else null end,
      status = case when v_completed then 'completed' else 'in_progress' end,
      completed_at = case when v_completed then v_now else null end,
      updated_at = v_now
  where id = p_session_id and user_id = p_user_id;

  delete from public.interview_answer_claims
  where session_id = p_session_id
    and question_index = p_question_index
    and user_id = p_user_id
    and claim_token = p_claim_token;

  return jsonb_build_object(
    'status', 'saved',
    'answered_count', v_count,
    'question_count', v_question_total,
    'overall_score', case when v_completed then v_score else null end,
    'completed', v_completed
  );
end;
$$;

-- Release only the claim belonging to this request.
create or replace function public.release_interview_answer_claim(
  p_user_id uuid,
  p_session_id uuid,
  p_question_index integer,
  p_claim_token uuid
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  delete from public.interview_answer_claims
  where session_id = p_session_id
    and question_index = p_question_index
    and user_id = p_user_id
    and claim_token = p_claim_token
  returning true;
$$;

revoke all on function public.claim_interview_answer(uuid, uuid, integer, uuid)
  from public, anon, authenticated;
revoke all on function public.finalize_interview_answer(uuid, uuid, integer, uuid, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.release_interview_answer_claim(uuid, uuid, integer, uuid)
  from public, anon, authenticated;

grant execute on function public.claim_interview_answer(uuid, uuid, integer, uuid)
  to service_role;
grant execute on function public.finalize_interview_answer(uuid, uuid, integer, uuid, text, jsonb)
  to service_role;
grant execute on function public.release_interview_answer_claim(uuid, uuid, integer, uuid)
  to service_role;

-- Verify that ordinary application roles cannot access the claims table or RPCs.
do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      if pg_catalog.has_table_privilege(
           v_role, 'public.interview_answer_claims',
           'select,insert,update,delete'
         )
         or pg_catalog.has_function_privilege(
           v_role,
           'public.claim_interview_answer(uuid,uuid,integer,uuid)',
           'execute'
         )
         or pg_catalog.has_function_privilege(
           v_role,
           'public.finalize_interview_answer(uuid,uuid,integer,uuid,text,jsonb)',
           'execute'
         )
         or pg_catalog.has_function_privilege(
           v_role,
           'public.release_interview_answer_claim(uuid,uuid,integer,uuid)',
           'execute'
         ) then
        raise exception
          'interview_answer_submission: role % has unauthorized access.',
          v_role;
      end if;
    end if;
  end loop;
end
$$;
