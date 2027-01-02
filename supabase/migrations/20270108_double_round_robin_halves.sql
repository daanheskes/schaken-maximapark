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
  v_estimate := v_shifts
    * ceil(2 * (v_t.time_minutes + 40 * v_t.increment_seconds / 60.0))
    + (v_shifts - 1) * 5 + case when v_rounds >= 4 then 10 else 0 end;
  if v_estimate > 2147483647 then raise exception 'De geschatte toernooiduur is te groot'; end if;
  update public.tournaments set status = 'started', started_at = now(), current_round = 1,
    total_rounds = v_rounds, base_boards = v_t.base_boards, estimated_duration_min = v_estimate::integer
    where id = p_tournament_id;
  if v_t.format = 'swiss' then perform public.pair_swiss_round(v_t.id, 1); end if;
  insert into public.player_stats (user_id, park_id, participations, check_ins)
  select user_id, park_id, 1, case when status = 'ready' then 1 else 0 end
  from public.tournament_participants where tournament_id = p_tournament_id and user_id is not null
  on conflict (user_id, park_id) do update
  set participations = public.player_stats.participations + 1,
      check_ins = public.player_stats.check_ins + excluded.check_ins;
end;
$$;
