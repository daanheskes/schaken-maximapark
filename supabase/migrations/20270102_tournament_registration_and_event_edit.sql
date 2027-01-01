-- Houd openbare toernooien ook tijdens het spelen zichtbaar.
do $$
declare
  v_columns text;
begin
  select string_agg(format('e.%I', a.attname), ', ' order by a.attnum) into v_columns
  from pg_attribute a
  where a.attrelid = 'public.visible_events'::regclass
    and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('registration_count', 'is_publicly_visible');
  execute format($view$
    create or replace view public.visible_events as
    select %s,
      coalesce(reg_counts.player_count, 0)::integer as registration_count,
      (e.created_by = auth.uid() or public.is_admin_user(auth.uid()) or
        (e.visibility = 'public' and (e.published_by_admin = true or
          ((e.starts_at >= now() + interval '6 hours' or exists
            (select 1 from public.tournaments t where t.event_id = e.id and t.status = 'started'))
           and coalesce(reg_counts.player_count, 0) >= 4)))) as is_publicly_visible
    from public.events e
    left join (
      select r.event_id, count(*) filter
        (where not (r.brings_coffee_cart and public.is_barista_user(r.user_id)))::integer as player_count
      from public.registrations r group by r.event_id
    ) reg_counts on reg_counts.event_id = e.id
  $view$, v_columns);
end;
$$;

create or replace function public.get_tournament_registration_statuses(p_event_ids text[])
returns table (event_id text, status text)
language sql stable security definer set search_path = public
as $$
  select t.event_id, t.status from public.tournaments t
  join public.visible_events e on e.id = t.event_id
  join public.events ev on ev.id = t.event_id
  where t.event_id = any(p_event_ids) and e.is_publicly_visible and ev.deleted_at is null;
$$;
revoke all on function public.get_tournament_registration_statuses(text[]) from public;
grant execute on function public.get_tournament_registration_statuses(text[]) to anon, authenticated;

-- Nieuwe inschrijvers wachten op toelating door een organisator.
create or replace function public.sync_tournament_participant(p_event_id text, p_user_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_registration public.registrations;
  v_name text;
  v_plays boolean;
begin
  select * into v_tournament from public.tournaments where event_id = p_event_id for update;
  if not found then return; end if;
  select * into v_registration from public.registrations where event_id = p_event_id and user_id = p_user_id;
  v_plays := found and not (v_registration.brings_coffee_cart and public.is_barista_user(p_user_id));

  if v_tournament.status = 'finished' then
    if v_plays then
      update public.tournament_participants set brings_pieces = v_registration.has_pieces, brings_board = v_registration.brings_board
      where tournament_id = v_tournament.id and user_id = p_user_id;
    end if;
    return;
  end if;
  if v_tournament.status = 'started' then
    if v_plays then
      select left(coalesce(nullif(trim(nickname), ''), 'Speler'), 16) into v_name from public.profiles where id = p_user_id;
      insert into public.tournament_participants
        (tournament_id, park_id, user_id, display_name, brings_pieces, brings_board, role)
      values (v_tournament.id, v_tournament.park_id, p_user_id, coalesce(v_name, 'Speler'),
        v_registration.has_pieces, v_registration.brings_board, 'player')
      on conflict (tournament_id, user_id) do nothing;
      if found then
        insert into public.player_stats (user_id, park_id, participations, check_ins)
        values (p_user_id, v_tournament.park_id, 1, 0)
        on conflict (user_id, park_id) do update
        set participations = public.player_stats.participations + 1;
      end if;
      update public.tournament_participants set brings_pieces = v_registration.has_pieces, brings_board = v_registration.brings_board
      where tournament_id = v_tournament.id and user_id = p_user_id;
    end if;
    return;
  end if;
  if not v_plays then
    delete from public.tournament_participants where tournament_id = v_tournament.id and user_id = p_user_id;
    return;
  end if;
  select left(coalesce(nullif(trim(nickname), ''), 'Speler'), 16) into v_name from public.profiles where id = p_user_id;
  insert into public.tournament_participants
    (tournament_id, park_id, user_id, display_name, brings_pieces, brings_board, role)
  values (v_tournament.id, v_tournament.park_id, p_user_id, coalesce(v_name, 'Speler'),
    v_registration.has_pieces, v_registration.brings_board,
    case when v_tournament.created_by = p_user_id then 'organizer' else 'player' end)
  on conflict (tournament_id, user_id) do update
  set brings_pieces = excluded.brings_pieces, brings_board = excluded.brings_board;
end;
$$;

create function public.tournament_withdrawal_locked(p_event_id text)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_status text;
begin
  select status into v_status from public.tournaments where event_id = p_event_id for update;
  return coalesce(v_status in ('started', 'finished'), false);
end;
$$;
revoke all on function public.tournament_withdrawal_locked(text) from public, anon, authenticated;
grant execute on function public.tournament_withdrawal_locked(text) to authenticated;

create function public.guard_finished_tournament_registration()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_status text;
begin
  if auth.uid() = new.user_id then
    select status into v_status from public.tournaments where event_id = new.event_id for update;
    if v_status = 'finished' and not exists
      (select 1 from public.registrations where event_id = new.event_id and user_id = new.user_id) then
      raise exception 'Inschrijven is niet meer mogelijk nadat het toernooi is afgerond';
    end if;
  end if;
  return new;
end;
$$;
create trigger registrations_guard_finished_tournament before insert on public.registrations
for each row execute function public.guard_finished_tournament_registration();

create function public.guard_tournament_withdrawal()
returns trigger language plpgsql set search_path = public
as $$
begin
  -- Accountverwijdering en beheeracties lopen via security-definerfuncties.
  if current_user in ('authenticated', 'anon') and auth.uid() = old.user_id then
    if public.tournament_withdrawal_locked(old.event_id) then
      raise exception 'Uitschrijven is niet meer mogelijk nadat het toernooi is gestart';
    end if;
  end if;
  return old;
end;
$$;
create trigger registrations_guard_tournament_withdrawal before delete on public.registrations
for each row execute function public.guard_tournament_withdrawal();

-- De chatfunctie is security definer en moet daarom dezelfde controle uitvoeren.
alter function public.post_event_chat_message(text, text) rename to post_event_chat_message_unchecked;
alter function public.post_event_chat_message(text, text, boolean) rename to post_event_chat_message_unchecked;
revoke all on function public.post_event_chat_message_unchecked(text, text),
  public.post_event_chat_message_unchecked(text, text, boolean) from public, anon, authenticated;

create function public.post_event_chat_message(p_event_id text, p_message text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_message = 'Ik kom helaas niet meer.' then
    if public.tournament_withdrawal_locked(p_event_id) then
      raise exception 'Uitschrijven is niet meer mogelijk nadat het toernooi is gestart';
    end if;
  end if;
  perform public.post_event_chat_message_unchecked(p_event_id, p_message);
end;
$$;
create function public.post_event_chat_message(p_event_id text, p_message text, p_test boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_message = 'Ik kom helaas niet meer.' then
    if public.tournament_withdrawal_locked(p_event_id) then
      raise exception 'Uitschrijven is niet meer mogelijk nadat het toernooi is gestart';
    end if;
  end if;
  perform public.post_event_chat_message_unchecked(p_event_id, p_message, p_test);
end;
$$;
revoke all on function public.post_event_chat_message(text, text),
  public.post_event_chat_message(text, text, boolean) from public, anon, authenticated;
grant execute on function public.post_event_chat_message(text, text),
  public.post_event_chat_message(text, text, boolean) to authenticated;

create function public.invalidate_event_weather()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (new.starts_at at time zone 'Europe/Amsterdam')::date is distinct from
     (old.starts_at at time zone 'Europe/Amsterdam')::date then
    delete from public.weather_cache where event_id = new.id;
  end if;
  return new;
end;
$$;
create trigger events_invalidate_weather after update of starts_at on public.events
for each row execute function public.invalidate_event_weather();
revoke all on function public.guard_finished_tournament_registration(), public.guard_tournament_withdrawal(),
  public.invalidate_event_weather() from public, anon, authenticated;
notify pgrst, 'reload schema';
