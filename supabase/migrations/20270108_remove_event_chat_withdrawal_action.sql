create or replace function public.post_event_chat_message(p_event_id text, p_message text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.post_event_chat_message_unchecked(p_event_id, p_message);
end;
$$;

create or replace function public.post_event_chat_message(p_event_id text, p_message text, p_test boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.post_event_chat_message_unchecked(p_event_id, p_message, p_test);
end;
$$;

create or replace function public.post_event_chat_message_unchecked(p_event_id text, p_message text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_start timestamptz;
declare v_end timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;

  p_message := btrim(p_message);
  if p_message = '' then raise exception 'Bericht mag niet leeg zijn'; end if;
  if char_length(p_message) > 500 then raise exception 'Bericht is te lang'; end if;

  select starts_at, starts_at + (duration_minutes * interval '1 minute')
  into v_start, v_end
  from public.events
  where id = p_event_id;

  if v_start is null then raise exception 'Speelmoment niet gevonden'; end if;
  if now() < v_start - interval '24 hours' or now() > v_end then
    raise exception 'De chat is op dit moment gesloten';
  end if;

  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid() and kind = 'preset' and created_at > now() - interval '10 minutes'
  ) then raise exception 'Cooldown'; end if;

  insert into public.event_chat_messages(event_id, user_id, message, kind)
  values (p_event_id, auth.uid(), p_message, 'preset');
end;
$$;

create or replace function public.post_event_chat_message_unchecked(p_event_id text, p_message text, p_test boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_start timestamptz;
declare v_end timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;

  p_message := btrim(p_message);
  if p_message = '' then raise exception 'Bericht mag niet leeg zijn'; end if;
  if char_length(p_message) > 500 then raise exception 'Bericht is te lang'; end if;

  if not coalesce(p_test, false) then
    perform public.post_event_chat_message_unchecked(p_event_id, p_message);
    return;
  end if;

  select starts_at, starts_at + (duration_minutes * interval '1 minute')
  into v_start, v_end
  from public.events
  where id = p_event_id;

  if v_start is null then raise exception 'Speelmoment niet gevonden'; end if;
  if now() < v_start - interval '24 hours' or now() > v_end then
    raise exception 'De chat is op dit moment gesloten';
  end if;

  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid() and kind = 'preset' and created_at > now() - interval '10 minutes'
  ) then raise exception 'Cooldown'; end if;

  insert into public.event_chat_messages(event_id, user_id, message, kind)
  values (p_event_id, auth.uid(), p_message, 'preset');
end;
$$;

revoke all on function public.post_event_chat_message(text, text),
  public.post_event_chat_message(text, text, boolean),
  public.post_event_chat_message_unchecked(text, text),
  public.post_event_chat_message_unchecked(text, text, boolean)
from public, anon, authenticated;

grant execute on function public.post_event_chat_message(text, text),
  public.post_event_chat_message(text, text, boolean) to authenticated;
