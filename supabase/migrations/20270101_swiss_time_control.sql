-- Bestaande toernooien behouden hun oorspronkelijke 10+0; nieuwe beginnen op 10+1.
alter table public.tournaments
  add column time_minutes integer not null default 10 check (time_minutes between 1 and 15),
  add column increment_seconds integer not null default 0 check (increment_seconds between 0 and 15),
  add column swiss_rounds integer not null default 5 check (swiss_rounds >= 1);
alter table public.tournaments alter column increment_seconds set default 1;

create function public.get_tournament_public_settings(p_event_id text)
returns table (format text, time_minutes integer, increment_seconds integer, swiss_rounds integer)
language sql stable security definer set search_path = public
as $$
  select t.format, t.time_minutes, t.increment_seconds, t.swiss_rounds
  from public.tournaments t where t.event_id = p_event_id;
$$;
revoke all on function public.get_tournament_public_settings(text) from public;
grant execute on function public.get_tournament_public_settings(text) to anon, authenticated;

create function public.set_tournament_settings(p_tournament_id uuid, p_minutes integer, p_increment_seconds integer, p_swiss_rounds integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_tournament public.tournaments;
begin
  v_tournament := public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  if p_minutes is null or p_minutes not between 1 and 15
    or p_increment_seconds is null or p_increment_seconds not between 0 and 15
    or (p_increment_seconds = 0 and v_tournament.increment_seconds <> 0)
    or p_swiss_rounds is null or p_swiss_rounds < 1 then
    raise exception 'Ongeldige toernooi-instellingen';
  end if;
  update public.tournaments set time_minutes = p_minutes, increment_seconds = p_increment_seconds,
    swiss_rounds = p_swiss_rounds where id = p_tournament_id;
end;
$$;

-- Only confirmed results count. Late entrants start with zero points.
create function public.swiss_player_scores(p_tournament_id uuid)
returns table (player_id uuid, points numeric, byes bigint, color_balance bigint, joined_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select p.id,
    coalesce(sum(case
      when g.status <> 'confirmed' then 0
      when g.result = 'bye' and g.white_id = p.id then 1
      when g.result = '0.5-0.5' then 0.5
      when g.result = '1-0' and g.white_id = p.id then 1
      when g.result = '0-1' and g.black_id = p.id then 1
      else 0 end), 0),
    count(*) filter (where g.black_id is null and g.result = 'bye'),
    count(*) filter (where g.black_id is not null and g.white_id = p.id)
      - count(*) filter (where g.black_id = p.id),
    p.created_at
  from public.tournament_participants p
  left join public.games g on g.tournament_id = p.tournament_id and (g.white_id = p.id or g.black_id = p.id)
  where p.tournament_id = p_tournament_id and p.status = 'ready'
  group by p.id, p.created_at;
$$;

-- Greedy score-group pairing: avoid rematches first, then minimize score difference.
-- A lowest-scoring player with the fewest previous byes gets the bye.
create function public.pair_swiss_round(p_tournament_id uuid, p_round integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_t public.tournaments;
  v_players uuid[];
  v_a uuid;
  v_b uuid;
  v_bye uuid;
  v_white uuid;
  v_black uuid;
  v_a_score numeric;
  v_a_balance bigint;
  v_b_balance bigint;
  v_capacity integer;
  v_owners uuid[];
  v_index integer := 0;
  v_board integer;
begin
  select * into v_t from public.tournaments where id = p_tournament_id;
  if v_t.format <> 'swiss' or p_round < 1 or p_round > v_t.total_rounds
    or exists (select 1 from public.games where tournament_id = p_tournament_id and round = p_round) then
    raise exception 'Zwitserse ronde kan niet worden ingedeeld';
  end if;
  select array_agg(s.player_id order by s.points desc, s.joined_at, s.player_id)
  into v_players from public.swiss_player_scores(p_tournament_id) s;
  if coalesce(cardinality(v_players), 0) < 2 then
    raise exception 'Er zijn minimaal 2 aanwezige spelers nodig';
  end if;
  select array_agg(p.id order by p.created_at, p.id) into v_owners
    from public.tournament_participants p
    where p.tournament_id = p_tournament_id and p.status = 'ready' and p.brings_board;
  v_capacity := v_t.base_boards + coalesce(cardinality(v_owners), 0);

  if cardinality(v_players) % 2 = 1 then
    select s.player_id into v_bye from public.swiss_player_scores(p_tournament_id) s
      order by s.byes, s.points, s.joined_at desc, s.player_id desc limit 1;
    v_players := array_remove(v_players, v_bye);
    insert into public.games (park_id, tournament_id, round, white_id, black_id, result, status)
      values (v_t.park_id, p_tournament_id, p_round, v_bye, null, 'bye', 'confirmed');
  end if;

  while cardinality(v_players) > 0 loop
    v_a := v_players[1];
    v_players := array_remove(v_players, v_a);
    select s.points, s.color_balance into v_a_score, v_a_balance
      from public.swiss_player_scores(p_tournament_id) s where s.player_id = v_a;
    select s.player_id, s.color_balance into v_b, v_b_balance
      from public.swiss_player_scores(p_tournament_id) s
      where s.player_id = any(v_players)
      order by
        (select count(*) from public.games g where g.tournament_id = p_tournament_id
          and ((g.white_id = v_a and g.black_id = s.player_id) or (g.black_id = v_a and g.white_id = s.player_id))),
        abs(s.points - v_a_score), s.points desc, s.joined_at, s.player_id
      limit 1;
    v_players := array_remove(v_players, v_b);
    if v_a_balance < v_b_balance or (v_a_balance = v_b_balance and (p_round + v_index) % 2 = 1) then
      v_white := v_a; v_black := v_b;
    else
      v_white := v_b; v_black := v_a;
    end if;
    v_board := (v_index % v_capacity) + 1;
    insert into public.games (park_id, tournament_id, round, match_index, shift, board_number, board_owner_id, white_id, black_id)
      values (v_t.park_id, p_tournament_id, p_round, 1, (v_index / v_capacity) + 1, v_board,
        case when v_board > v_t.base_boards then v_owners[v_board - v_t.base_boards] end, v_white, v_black);
    v_index := v_index + 1;
  end loop;
end;
$$;

create or replace function public.advance_tournament(p_tournament_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_t public.tournaments;
begin
  select * into v_t from public.tournaments where id = p_tournament_id for update;
  if v_t.format = 'swiss' then
    if v_t.status = 'started' and v_t.current_round < v_t.total_rounds
      and exists (select 1 from public.games where tournament_id = p_tournament_id and round = v_t.current_round)
      and not exists (select 1 from public.games where tournament_id = p_tournament_id
        and round = v_t.current_round and status <> 'confirmed') then
      perform public.pair_swiss_round(p_tournament_id, v_t.current_round + 1);
      update public.tournaments set current_round = current_round + 1 where id = p_tournament_id;
    end if;
    return;
  end if;
  loop
    update public.tournaments t set current_round = t.current_round + 1
    where t.id = p_tournament_id and t.status = 'started' and t.current_round < t.total_rounds
      and not exists (select 1 from public.games g
        where g.tournament_id = t.id and g.round = t.current_round and g.status <> 'confirmed');
    exit when not found;
  end loop;
end;
$$;

create or replace function public.start_tournament(p_tournament_id uuid, p_format text, p_games jsonb, p_estimated_minutes integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_t public.tournaments;
  v_players integer;
  v_boards integer;
  v_rounds integer;
  v_shifts bigint;
  v_estimate bigint;
begin
  v_t := public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  if v_t.format <> p_format then raise exception 'Het format is intussen gewijzigd; probeer het opnieuw'; end if;
  select count(*), v_t.base_boards + count(*) filter (where brings_board)
    into v_players, v_boards from public.tournament_participants
    where tournament_id = p_tournament_id and status = 'ready';
  if v_players < 2 then raise exception 'Er zijn minimaal 2 spelers met status ready nodig'; end if;
  select base_boards into v_t.base_boards from public.parks where id = v_t.park_id;
  select v_t.base_boards + count(*) into v_boards from public.tournament_participants
    where tournament_id = p_tournament_id and status = 'ready' and brings_board;

  if v_t.format <> 'swiss' then
    perform public.insert_tournament_games(v_t, p_games, 0);
    if exists (select 1 from public.tournament_participants p
      where p.tournament_id = p_tournament_id and p.status = 'ready'
      and not exists (select 1 from public.games g
        where g.tournament_id = p_tournament_id and (g.white_id = p.id or g.black_id = p.id))) then
      raise exception 'De deelnemerslijst is gewijzigd; probeer het opnieuw';
    end if;
    select max(round) into v_rounds from public.games where tournament_id = p_tournament_id;
  else
    v_rounds := v_t.swiss_rounds;
  end if;
  v_shifts := v_rounds::bigint * ceil((v_players / 2)::numeric / v_boards);
  v_estimate := v_shifts * case when v_t.format = 'double_round_robin' then 2 else 1 end
    * ceil(2 * (v_t.time_minutes + 40 * v_t.increment_seconds / 60.0))
    + (v_shifts - 1) * 5 + case when v_rounds >= 4 then 10 else 0 end;
  if v_estimate > 2147483647 then raise exception 'De geschatte toernooiduur is te groot'; end if;
  update public.tournaments set status = 'started', started_at = now(), current_round = 1,
    total_rounds = v_rounds, base_boards = v_t.base_boards, estimated_duration_min = v_estimate::integer
    where id = p_tournament_id;
  if v_t.format = 'swiss' then perform public.pair_swiss_round(p_tournament_id, 1); end if;
  insert into public.player_stats (user_id, park_id, participations, check_ins)
  select user_id, park_id, 1, case when status = 'ready' then 1 else 0 end
  from public.tournament_participants where tournament_id = p_tournament_id and user_id is not null
  on conflict (user_id, park_id) do update
  set participations = public.player_stats.participations + 1,
      check_ins = public.player_stats.check_ins + excluded.check_ins;
end;
$$;

create or replace function public.admit_late(p_tournament_id uuid, p_participant_id uuid, p_guest_name text, p_games jsonb, p_expected_round integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_t public.tournaments;
begin
  v_t := public.lock_tournament_as_organizer(p_tournament_id, array['started']);
  if v_t.current_round <> p_expected_round then raise exception 'Er is intussen een nieuwe ronde begonnen; probeer het opnieuw'; end if;
  if v_t.format = 'swiss' and v_t.current_round >= v_t.total_rounds then
    raise exception 'Er volgt geen ronde meer om in te stromen';
  end if;
  if exists (select 1 from public.games where tournament_id = p_tournament_id
    and (white_id = p_participant_id or black_id = p_participant_id))
    or exists (select 1 from public.tournament_participants where id = p_participant_id
      and tournament_id = p_tournament_id and status = 'ready') then
    raise exception 'Deze deelnemer staat al in het schema';
  end if;
  if p_guest_name is not null then
    if exists (select 1 from public.tournament_participants
      where tournament_id = p_tournament_id and lower(display_name) = lower(trim(p_guest_name))) then
      raise exception 'Er is al een deelnemer met deze naam';
    end if;
    insert into public.tournament_participants (id, tournament_id, park_id, display_name, is_guest, status)
    values (p_participant_id, p_tournament_id, v_t.park_id, trim(p_guest_name), true, 'ready');
  else
    update public.player_stats s set check_ins = s.check_ins + 1 from public.tournament_participants p
      where p.id = p_participant_id and p.tournament_id = p_tournament_id and p.status = 'joined'
        and s.user_id = p.user_id and s.park_id = p.park_id;
    update public.tournament_participants set status = 'ready'
      where id = p_participant_id and tournament_id = p_tournament_id and status = 'joined';
    if not found then raise exception 'Deelnemer niet gevonden'; end if;
  end if;
  if v_t.format <> 'swiss' then
    delete from public.games where tournament_id = p_tournament_id and round > v_t.current_round;
    perform public.insert_tournament_games(v_t, p_games, v_t.current_round);
    update public.tournaments set total_rounds = (select max(round) from public.games where tournament_id = p_tournament_id)
      where id = p_tournament_id;
    perform public.advance_tournament(p_tournament_id);
  end if;
end;
$$;

-- Once a subsequent Swiss round exists, past results must not invalidate its pairings.
create function public.protect_swiss_results()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (new.result is distinct from old.result or new.status is distinct from old.status)
    and exists (select 1 from public.tournaments t where t.id = old.tournament_id
      and t.format = 'swiss' and old.round < t.current_round) then
    raise exception 'Een vorige Zwitserse ronde kan niet meer worden gewijzigd';
  end if;
  return new;
end;
$$;
create trigger protect_swiss_results before update on public.games
  for each row execute function public.protect_swiss_results();

revoke all on function public.swiss_player_scores(uuid), public.pair_swiss_round(uuid, integer),
  public.protect_swiss_results(), public.set_tournament_settings(uuid, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.set_tournament_settings(uuid, integer, integer, integer) to authenticated;
notify pgrst, 'reload schema';
