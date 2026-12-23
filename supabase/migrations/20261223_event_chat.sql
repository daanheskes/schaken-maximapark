create table if not exists public.event_chat_messages (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  user_id uuid references auth.users(id) on delete cascade,
  message text not null,
  kind text not null default 'preset' check (kind in ('preset', 'withdrawal')),
  created_at timestamptz not null default now()
);

alter table public.event_chat_messages enable row level security;

drop policy if exists "Event chat is readable by everyone" on public.event_chat_messages;
create policy "Event chat is readable by everyone"
  on public.event_chat_messages for select using (true);

drop policy if exists "Users can insert own event chat messages" on public.event_chat_messages;
create policy "Users can insert own event chat messages"
  on public.event_chat_messages for insert
  with check (auth.uid() = user_id);

grant select on table public.event_chat_messages to anon, authenticated;
grant insert on table public.event_chat_messages to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.event_chat_messages;
exception when duplicate_object then null;
end $$;

create or replace function public.post_event_chat_message(p_event_id text, p_message text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_message not in ('Ik ben er vandaag bij!', 'Ik ben er binnen 10 minuten...', 'Ik kom vandaag wat later...', 'Ik kom helaas niet meer.') then raise exception 'Ongeldig bericht'; end if;

  v_start := (substring(p_event_id from 7) || ' 11:00')::timestamp at time zone 'Europe/Amsterdam';
  if now() < v_start - interval '2 hours' or now() > v_start + interval '30 minutes' then
    raise exception 'De chat is op dit moment gesloten';
  end if;

  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid()
      and kind = 'preset'
      and created_at > now() - interval '10 minutes'
  ) then
    raise exception 'Cooldown';
  end if;

  if p_message = 'Ik kom helaas niet meer.' then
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
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_message not in ('Ik ben er vandaag bij!', 'Ik ben er binnen 10 minuten...', 'Ik kom vandaag wat later...', 'Ik kom helaas niet meer.') then raise exception 'Ongeldig bericht'; end if;
  if not coalesce(p_test, false) then
    perform public.post_event_chat_message(p_event_id, p_message);
    return;
  end if;
  if exists (
    select 1 from public.event_chat_messages
    where user_id = auth.uid()
      and kind = 'preset'
      and created_at > now() - interval '10 minutes'
  ) then
    raise exception 'Cooldown';
  end if;
  if p_message = 'Ik kom helaas niet meer.' then
    delete from public.registrations where event_id = p_event_id and user_id = auth.uid();
    delete from public.event_chat_messages
    where event_id = p_event_id and user_id = auth.uid() and kind = 'withdrawal';
    insert into public.event_chat_messages(event_id, user_id, message, kind)
    select p_event_id, auth.uid(),
      coalesce(nullif(trim(p.nickname), ''), 'Iemand') || ' heeft zich uitgeschreven...',
      'withdrawal'
    from public.profiles p where p.id = auth.uid();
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

create or replace function public.handle_event_registration_chat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id text;
  v_start timestamptz;
  v_name text;
begin
  v_event_id := coalesce(old.event_id, new.event_id);
  v_start := (substring(v_event_id from 7) || ' 11:00')::timestamp at time zone 'Europe/Amsterdam';

  if tg_op = 'DELETE' then
    if now() >= v_start - interval '2 hours' and now() <= v_start + interval '30 minutes' then
      select coalesce(nullif(trim(p.nickname), ''), 'Iemand') into v_name
      from public.profiles p where p.id = old.user_id;
      insert into public.event_chat_messages(event_id, user_id, message, kind)
      values (v_event_id, old.user_id, v_name || ' heeft zich uitgeschreven...', 'withdrawal');
    end if;
  elsif tg_op = 'INSERT' then
    delete from public.event_chat_messages
    where event_id = v_event_id and user_id = new.user_id and kind = 'withdrawal';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists registrations_event_chat on public.registrations;
create trigger registrations_event_chat
  after insert or delete on public.registrations
  for each row execute function public.handle_event_registration_chat();
