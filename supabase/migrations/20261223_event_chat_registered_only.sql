create or replace function public.post_event_chat_message(p_event_id text, p_message text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_start timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from public.registrations where event_id = p_event_id and user_id = auth.uid()) then
    raise exception 'Alleen ingeschreven spelers kunnen de chat gebruiken';
  end if;
  if p_message not in ('Ik ben er vandaag bij!', 'Ik ben er binnen 10 minuten...', 'Ik kom vandaag wat later...', 'Ik kom helaas niet meer.') then raise exception 'Ongeldig bericht'; end if;

  v_start := (substring(p_event_id from 7) || ' 11:00')::timestamp at time zone 'Europe/Amsterdam';
  if now() < v_start - interval '2 hours' or now() > v_start + interval '30 minutes' then
    raise exception 'De chat is op dit moment gesloten';
  end if;
  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid() and kind = 'preset' and created_at > now() - interval '10 minutes'
  ) then raise exception 'Cooldown'; end if;

  if p_message = 'Ik kom helaas niet meer.' then
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    values (p_event_id, auth.uid(), p_message, 'preset');
    delete from public.registrations where event_id = p_event_id and user_id = auth.uid();
  else
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    values (p_event_id, auth.uid(), p_message, 'preset');
  end if;
end;
$$;

create or replace function public.post_event_chat_message(p_event_id text, p_message text, p_test boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_name text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from public.registrations where event_id = p_event_id and user_id = auth.uid()) then
    raise exception 'Alleen ingeschreven spelers kunnen de chat gebruiken';
  end if;
  if p_message not in ('Ik ben er vandaag bij!', 'Ik ben er binnen 10 minuten...', 'Ik kom vandaag wat later...', 'Ik kom helaas niet meer.') then raise exception 'Ongeldig bericht'; end if;
  if not coalesce(p_test, false) then
    perform public.post_event_chat_message(p_event_id, p_message);
    return;
  end if;
  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid() and kind = 'preset' and created_at > now() - interval '10 minutes'
  ) then raise exception 'Cooldown'; end if;

  if p_message = 'Ik kom helaas niet meer.' then
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    values (p_event_id, auth.uid(), p_message, 'preset');
    delete from public.registrations where event_id = p_event_id and user_id = auth.uid();
    delete from public.event_chat_messages
    where event_id = p_event_id and user_id = auth.uid() and kind = 'withdrawal';
    select coalesce(nullif(trim(p.nickname), ''), 'Iemand') into v_name
    from public.profiles p where p.id = auth.uid();
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    values (p_event_id, auth.uid(), coalesce(v_name, 'Iemand') || ' heeft zich uitgeschreven...', 'withdrawal');
  else
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    values (p_event_id, auth.uid(), p_message, 'preset');
  end if;
end;
$$;

revoke all on function public.post_event_chat_message(text, text) from public;
revoke all on function public.post_event_chat_message(text, text) from anon;
grant execute on function public.post_event_chat_message(text, text) to authenticated;
revoke all on function public.post_event_chat_message(text, text, boolean) from public;
revoke all on function public.post_event_chat_message(text, text, boolean) from anon;
grant execute on function public.post_event_chat_message(text, text, boolean) to authenticated;
