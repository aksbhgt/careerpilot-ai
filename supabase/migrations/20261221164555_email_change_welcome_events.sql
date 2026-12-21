create table public.email_change_welcome_events (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    recipient_email text not null,
    status text not null default 'pending'
        check (status in ('pending', 'sending', 'sent', 'failed')),
    resend_email_id text,
    idempotency_key text not null unique,
    attempt_count integer not null default 0 check (attempt_count >= 0),
    locked_until timestamptz,
    last_error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    sent_at timestamptz,
    constraint email_change_welcome_events_user_email_unique
        unique (user_id, recipient_email)
);

alter table public.email_change_welcome_events enable row level security;

revoke all on public.email_change_welcome_events
    from public, anon, authenticated;

grant all on public.email_change_welcome_events to service_role;

create or replace function public.claim_email_change_welcome(
    p_user_id uuid,
    p_recipient_email text,
    p_idempotency_key text
)
returns table(outcome text, event_id uuid, idempotency_key text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_event public.email_change_welcome_events%rowtype;
begin
    insert into public.email_change_welcome_events (
        user_id, recipient_email, idempotency_key
    )
    values (
        p_user_id, lower(trim(p_recipient_email)), p_idempotency_key
    )
    on conflict (user_id, recipient_email) do nothing;

    select *
    into v_event
    from public.email_change_welcome_events e
    where e.user_id = p_user_id
      and e.recipient_email = lower(trim(p_recipient_email));

    if v_event.status = 'sent' then
        return query select 'already_sent'::text, v_event.id, v_event.idempotency_key;
        return;
    end if;

    update public.email_change_welcome_events e
    set status = 'sending',
        attempt_count = e.attempt_count + 1,
        locked_until = now() + interval '5 minutes',
        updated_at = now(),
        last_error = null
    where e.id = v_event.id
      and (
          e.status in ('pending', 'failed')
          or (e.status = 'sending' and (
    e.locked_until is null or e.locked_until <= now()
))
      )
    returning e.* into v_event;

    if found then
        return query select 'claimed'::text, v_event.id, v_event.idempotency_key;
        return;
    end if;

    select *
    into v_event
    from public.email_change_welcome_events e
    where e.user_id = p_user_id
      and e.recipient_email = lower(trim(p_recipient_email));

    if v_event.status = 'sent' then
        return query select 'already_sent'::text, v_event.id, v_event.idempotency_key;
    else
        return query select 'in_progress'::text, v_event.id, v_event.idempotency_key;
    end if;
end;
$$;

revoke all on function public.claim_email_change_welcome(uuid, text, text)
    from public, anon, authenticated;

grant execute on function public.claim_email_change_welcome(uuid, text, text)
    to service_role;
