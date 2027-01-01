-- De persoonlijke wedstrijdkaart telt ook voor organisatoren als spelersinvoer.
create or replace function public.submit_tournament_result(p_game_id uuid, p_result text, p_as_player boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games;
  v_tournament public.tournaments;
  v_is_white boolean;
  v_is_black boolean;
  v_white text;
  v_black text;
begin
  select * into v_game from public.games where id = p_game_id;
  if not found then
    raise exception 'Partij niet gevonden';
  end if;
  select * into v_tournament from public.tournaments where id = v_game.tournament_id for update;
  select * into v_game from public.games where id = p_game_id for update;
  if not found or v_tournament.status <> 'started' or v_game.black_id is null
    or v_game.round > v_tournament.current_round then
    raise exception 'Voor deze partij kan nu geen uitslag worden ingevoerd';
  end if;
  if p_result is not null and p_result not in ('1-0', '0.5-0.5', '0-1') then
    raise exception 'Ongeldige uitslag';
  end if;

  if not p_as_player and public.is_tournament_organizer(v_game.tournament_id, auth.uid()) then
    if v_game.status = 'disputed' and p_result is null then
      raise exception 'Kies een uitslag om het conflict op te lossen';
    end if;
    update public.games
    set result = p_result,
        status = case when p_result is null then 'pending' else 'confirmed' end,
        white_reported = null,
        black_reported = null,
        updated_at = now()
    where id = p_game_id;
  else
    select
      coalesce(bool_or(id = v_game.white_id), false),
      coalesce(bool_or(id = v_game.black_id), false)
    into v_is_white, v_is_black
    from public.tournament_participants
    where tournament_id = v_game.tournament_id and user_id = auth.uid();

    if not (v_is_white or v_is_black) or p_result is null then
      raise exception 'Je bent geen speler in deze partij';
    end if;
    if v_game.status = 'confirmed' then
      raise exception 'De uitslag staat al vast; vraag een organisator om hem aan te passen';
    end if;
    if v_game.status = 'disputed' then
      raise exception 'Dit conflict moet door een organisator worden opgelost';
    end if;

    v_white := case when v_is_white then p_result else v_game.white_reported end;
    v_black := case when v_is_black then p_result else v_game.black_reported end;
    update public.games
    set white_reported = v_white,
        black_reported = v_black,
        result = case when v_white = v_black then v_white end,
        status = case
          when v_white is null or v_black is null then 'pending'
          when v_white = v_black then 'confirmed'
          else 'disputed'
        end,
        updated_at = now()
    where id = p_game_id;
  end if;
  perform public.advance_tournament(v_game.tournament_id);
end;
$$;

create or replace function public.report_game_result(p_game_id uuid, p_result text)
returns void language sql security definer set search_path = public
as $$ select public.submit_tournament_result(p_game_id, p_result, false) $$;

create function public.report_player_game_result(p_game_id uuid, p_result text)
returns void language sql security definer set search_path = public
as $$ select public.submit_tournament_result(p_game_id, p_result, true) $$;

create or replace function public.finish_tournament(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(p_tournament_id, array['started']);
  if exists (select 1 from public.games where tournament_id = p_tournament_id and status = 'disputed') then
    raise exception 'Los eerst alle conflicten op';
  end if;
  update public.tournaments
  set status = 'finished', finished_at = now()
  where id = p_tournament_id;
  perform public.apply_tournament_ratings(p_tournament_id);
end;
$$;

revoke all on function public.submit_tournament_result(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.report_player_game_result(uuid, text) from public, anon, authenticated;
grant execute on function public.report_player_game_result(uuid, text) to authenticated;
notify pgrst, 'reload schema';
