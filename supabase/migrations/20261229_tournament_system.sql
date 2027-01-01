-- Toernooisysteem: parken, deelnemers, gedeelde games-tabel en verborgen Glicko-2 rating.
-- Alle schrijfacties lopen via security definer-functies; clients hebben alleen leesrechten.

-- 1. Parken, park_id op speelmomenten en extra inschrijfopties
create table if not exists public.parks (
  id text primary key,
  name text not null,
  base_boards integer not null default 7 check (base_boards >= 1)
);

insert into public.parks (id, name, base_boards)
values ('maximapark', 'Máximapark', 7)
on conflict (id) do nothing;

alter table public.events
  add column if not exists park_id text not null default 'maximapark' references public.parks (id);

alter table public.registrations
  add column if not exists brings_board boolean not null default false,
  add column if not exists cart_extras text[] not null default '{}'
    check (cart_extras <@ array['thee', 'warme_choco']);

-- Extra aanbod van de koffiekar; spelers mogen elkaars inschrijvingen niet rechtstreeks lezen.
create or replace function public.get_cart_offerings(p_event_ids text[])
returns table (event_id text, extras text[])
language sql
stable
security definer
set search_path = public
as $$
  select r.event_id, r.cart_extras
  from public.registrations r
  where r.event_id = any (p_event_ids)
    and r.brings_coffee_cart
    and public.is_barista_user(r.user_id);
$$;

grant execute on function public.get_cart_offerings(text[]) to anon, authenticated;

-- 2. Het oude Swiss + knock-out schema vervangen (alleen als het leeg is)
do $$
declare
  v_has_rows boolean;
begin
  if to_regclass('public.tournament_matches') is null then
    return;
  end if;
  execute 'select exists (select 1 from public.tournaments)' into v_has_rows;
  if v_has_rows then
    raise exception 'Oude toernooitabellen bevatten data; migreer die eerst handmatig.';
  end if;
  drop function if exists public.report_tournament_match_result(uuid, text);
  drop table if exists public.tournament_standings;
  drop table public.tournament_matches;
  drop table public.tournaments;
end;
$$;

-- 3. Tabellen
create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique references public.events (id) on delete cascade,
  park_id text not null references public.parks (id),
  format text not null default 'round_robin'
    check (format in ('round_robin', 'double_round_robin', 'swiss')),
  status text not null default 'open' check (status in ('draft', 'open', 'started', 'finished')),
  base_boards integer not null default 7 check (base_boards >= 1),
  current_round integer not null default 0,
  total_rounds integer not null default 0,
  estimated_duration_min integer,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.tournament_checkin_codes (
  tournament_id uuid primary key references public.tournaments (id) on delete cascade,
  code text not null
);

create table if not exists public.tournament_participants (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  park_id text not null references public.parks (id),
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 16),
  is_guest boolean not null default false,
  role text not null default 'player' check (role in ('player', 'organizer')),
  status text not null default 'joined' check (status in ('joined', 'ready')),
  brings_pieces boolean not null default false,
  brings_board boolean not null default false,
  is_regular boolean not null default false,
  is_youth boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tournament_id, user_id),
  check (not is_guest or user_id is null)
);

-- white_id, black_id en board_owner_id verwijzen naar deelnemers, zodat gasten ook meetellen.
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  park_id text not null references public.parks (id),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  round integer not null check (round >= 1),
  match_index smallint not null default 1 check (match_index in (1, 2)),
  shift integer not null default 1 check (shift >= 1),
  board_number integer check (board_number >= 1),
  board_owner_id uuid references public.tournament_participants (id),
  white_id uuid not null references public.tournament_participants (id),
  black_id uuid references public.tournament_participants (id),
  result text check (result in ('1-0', '0.5-0.5', '0-1', 'bye')),
  status text not null default 'pending' check (status in ('pending', 'disputed', 'confirmed')),
  white_reported text check (white_reported in ('1-0', '0.5-0.5', '0-1')),
  black_reported text check (black_reported in ('1-0', '0.5-0.5', '0-1')),
  updated_at timestamptz not null default now(),
  check (white_id is distinct from black_id)
);

create index if not exists games_tournament_round_idx on public.games (tournament_id, round);

-- Opkomst en rating: alleen voor intern gebruik, niet zichtbaar voor clients.
create table if not exists public.player_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  park_id text not null references public.parks (id),
  participations integer not null default 0,
  check_ins integer not null default 0,
  primary key (user_id, park_id)
);

create table if not exists public.player_ratings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rating double precision not null default 1500,
  rd double precision not null default 350,
  volatility double precision not null default 0.06,
  games integer not null default 0
);

-- 4. Interne helpers
create or replace function public.is_tournament_organizer(p_tournament_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null
    and not exists (select 1 from public.profiles where id = p_user_id and banned)
    and exists (
      select 1
      from public.tournaments t
      join public.events e on e.id = t.event_id
      where t.id = p_tournament_id
        and (
          public.is_admin_user(p_user_id)
          or t.created_by = p_user_id
          or e.created_by = p_user_id
          or exists (
            select 1 from public.tournament_participants p
            where p.tournament_id = t.id and p.user_id = p_user_id and p.role = 'organizer'
          )
        )
    );
$$;

-- Vergrendelt het toernooi en controleert organisatorrechten en status.
create or replace function public.lock_tournament_as_organizer(p_tournament_id uuid, p_statuses text[])
returns public.tournaments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
begin
  select * into v_tournament from public.tournaments where id = p_tournament_id for update;
  if not found then
    raise exception 'Toernooi niet gevonden';
  end if;
  if not public.is_tournament_organizer(p_tournament_id, auth.uid()) then
    raise exception 'Alleen organisatoren mogen dit';
  end if;
  if not (v_tournament.status = any (p_statuses)) then
    raise exception 'Dit kan niet meer in deze fase van het toernooi';
  end if;
  return v_tournament;
end;
$$;

create or replace function public.sync_tournament_participant(p_event_id text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_registration public.registrations;
  v_name text;
  v_plays boolean;
begin
  select * into v_tournament from public.tournaments where event_id = p_event_id;
  if not found then
    return;
  end if;

  select * into v_registration from public.registrations
  where event_id = p_event_id and user_id = p_user_id;
  -- Een barista met koffiekar speelt niet mee.
  v_plays := found
    and not (v_registration.brings_coffee_cart and public.is_barista_user(p_user_id));

  if v_tournament.status in ('started', 'finished') then
    if v_plays then
      update public.tournament_participants
      set brings_pieces = v_registration.has_pieces, brings_board = v_registration.brings_board
      where tournament_id = v_tournament.id and user_id = p_user_id;
    end if;
    return;
  end if;

  if not v_plays then
    delete from public.tournament_participants
    where tournament_id = v_tournament.id and user_id = p_user_id;
    return;
  end if;

  select left(coalesce(nullif(trim(nickname), ''), 'Speler'), 16) into v_name
  from public.profiles where id = p_user_id;

  insert into public.tournament_participants
    (tournament_id, park_id, user_id, display_name, brings_pieces, brings_board, role)
  values (
    v_tournament.id, v_tournament.park_id, p_user_id, coalesce(v_name, 'Speler'),
    v_registration.has_pieces, v_registration.brings_board,
    case when v_tournament.created_by = p_user_id then 'organizer' else 'player' end
  )
  on conflict (tournament_id, user_id) do update
  set brings_pieces = excluded.brings_pieces, brings_board = excluded.brings_board;
end;
$$;

create or replace function public.handle_registration_tournament_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.sync_tournament_participant(old.event_id, old.user_id);
  else
    perform public.sync_tournament_participant(new.event_id, new.user_id);
  end if;
  return null;
end;
$$;

drop trigger if exists registrations_sync_tournament on public.registrations;
create trigger registrations_sync_tournament
after insert or update or delete on public.registrations
for each row
execute function public.handle_registration_tournament_sync();

create or replace function public.handle_profile_tournament_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.nickname is distinct from old.nickname and nullif(trim(new.nickname), '') is not null then
    update public.tournament_participants
    set display_name = left(trim(new.nickname), 16)
    where user_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists profiles_sync_tournament_name on public.profiles;
create trigger profiles_sync_tournament_name
after update on public.profiles
for each row
execute function public.handle_profile_tournament_name();

-- Voegt de door de paring-engine gemaakte partijen toe.
create or replace function public.insert_tournament_games(
  p_tournament public.tournaments,
  p_games jsonb,
  p_after_round integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(jsonb_array_length(p_games), 0) = 0 then
    raise exception 'Geen partijen ontvangen';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_games) as g(round int, "whiteId" uuid, "blackId" uuid, "boardOwnerId" uuid)
    cross join lateral (values (g."whiteId"), (g."blackId"), (g."boardOwnerId")) as ref(id)
    where g.round <= p_after_round
      or g."whiteId" is null
      or (
        ref.id is not null and not exists (
          select 1 from public.tournament_participants p
          where p.id = ref.id and p.tournament_id = p_tournament.id and p.status = 'ready'
        )
      )
  ) then
    raise exception 'Ongeldig wedstrijdschema';
  end if;

  insert into public.games
    (park_id, tournament_id, round, match_index, shift, board_number, board_owner_id,
     white_id, black_id, result, status)
  select
    p_tournament.park_id, p_tournament.id, g.round, g."matchIndex", g.shift, g."boardNumber",
    g."boardOwnerId", g."whiteId", g."blackId",
    case when g."blackId" is null then 'bye' end,
    case when g."blackId" is null then 'confirmed' else 'pending' end
  from jsonb_to_recordset(p_games) as g(
    round int, "matchIndex" int, shift int, "boardNumber" int,
    "boardOwnerId" uuid, "whiteId" uuid, "blackId" uuid
  );
end;
$$;

create or replace function public.advance_tournament(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  loop
    update public.tournaments t
    set current_round = t.current_round + 1
    where t.id = p_tournament_id
      and t.status = 'started'
      and t.current_round < t.total_rounds
      and not exists (
        select 1 from public.games g
        where g.tournament_id = t.id and g.round = t.current_round and g.status <> 'confirmed'
      );
    exit when not found;
  end loop;
end;
$$;

-- Glicko-2 (http://www.glicko.net/glicko/glicko2.pdf), tau = 0.5
create or replace function public.glicko2_rate(
  p_rating double precision,
  p_rd double precision,
  p_volatility double precision,
  p_opp_ratings double precision[],
  p_opp_rds double precision[],
  p_scores double precision[],
  out rating double precision,
  out rd double precision,
  out volatility double precision
)
language plpgsql
immutable
set search_path = public
as $$
declare
  c_scale constant double precision := 173.7178;
  c_tau constant double precision := 0.5;
  mu double precision := (p_rating - 1500) / c_scale;
  phi double precision := p_rd / c_scale;
  g double precision;
  e double precision;
  v_inverse double precision := 0;
  v_sum double precision := 0;
  v double precision;
  delta double precision;
  a double precision := ln(p_volatility ^ 2);
  x_a double precision;
  x_b double precision;
  x_c double precision;
  f_a double precision;
  f_b double precision;
  f_c double precision;
  k integer := 1;
  phi_star double precision;
  phi_new double precision;

  i integer;
begin
  for i in 1 .. array_length(p_scores, 1) loop
    g := 1 / sqrt(1 + 3 * (p_opp_rds[i] / c_scale) ^ 2 / pi() ^ 2);
    e := 1 / (1 + exp(-g * (mu - (p_opp_ratings[i] - 1500) / c_scale)));
    v_inverse := v_inverse + g ^ 2 * e * (1 - e);
    v_sum := v_sum + g * (p_scores[i] - e);
  end loop;
  v := 1 / v_inverse;
  delta := v * v_sum;

  x_a := a;
  if delta ^ 2 > phi ^ 2 + v then
    x_b := ln(delta ^ 2 - phi ^ 2 - v);
  else
    loop
      x_b := a - k * c_tau;
      exit when exp(x_b) * (delta ^ 2 - phi ^ 2 - v - exp(x_b)) / (2 * (phi ^ 2 + v + exp(x_b)) ^ 2)
        - (x_b - a) / c_tau ^ 2 >= 0;
      k := k + 1;
    end loop;
  end if;

  f_a := exp(x_a) * (delta ^ 2 - phi ^ 2 - v - exp(x_a)) / (2 * (phi ^ 2 + v + exp(x_a)) ^ 2)
    - (x_a - a) / c_tau ^ 2;
  f_b := exp(x_b) * (delta ^ 2 - phi ^ 2 - v - exp(x_b)) / (2 * (phi ^ 2 + v + exp(x_b)) ^ 2)
    - (x_b - a) / c_tau ^ 2;

  for i in 1 .. 100 loop
    exit when abs(x_b - x_a) <= 0.000001;
    x_c := x_a + (x_a - x_b) * f_a / (f_b - f_a);
    f_c := exp(x_c) * (delta ^ 2 - phi ^ 2 - v - exp(x_c)) / (2 * (phi ^ 2 + v + exp(x_c)) ^ 2)
      - (x_c - a) / c_tau ^ 2;
    if f_c * f_b <= 0 then
      x_a := x_b;
      f_a := f_b;
    else
      f_a := f_a / 2;
    end if;
    x_b := x_c;
    f_b := f_c;
  end loop;

  volatility := exp(x_a / 2);
  phi_star := sqrt(phi ^ 2 + volatility ^ 2);
  phi_new := 1 / sqrt(1 / phi_star ^ 2 + 1 / v);
  rating := 1500 + c_scale * (mu + phi_new ^ 2 * v_sum);
  rd := c_scale * phi_new;
end;
$$;

-- Verwerkt alle partijen tussen spelers met een account in één batch.
create or replace function public.apply_tournament_ratings(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.player_ratings (user_id)
  select user_id from public.tournament_participants
  where tournament_id = p_tournament_id and user_id is not null
  on conflict (user_id) do nothing;

  -- Eén statement, zodat iedereen tegen de ratings van vóór het toernooi wordt berekend.
  with results as (
    select w.user_id as player, b.user_id as opponent,
      case g.result when '1-0' then 1.0 when '0-1' then 0.0 else 0.5 end as score
    from public.games g
    join public.tournament_participants w on w.id = g.white_id
    join public.tournament_participants b on b.id = g.black_id
    where g.tournament_id = p_tournament_id and g.status = 'confirmed'
      and w.user_id is not null and b.user_id is not null
  ),
  both_sides as (
    select player, opponent, score from results
    union all
    select opponent, player, 1.0 - score from results
  ),
  batch as (
    select s.player,
      array_agg(o.rating) as opp_ratings,
      array_agg(o.rd) as opp_rds,
      array_agg(s.score::double precision) as scores
    from both_sides s
    join public.player_ratings o on o.user_id = s.opponent
    group by s.player
  ),
  rated as (
    select b.player, n.rating, n.rd, n.volatility, array_length(b.scores, 1) as played
    from batch b
    join public.player_ratings r on r.user_id = b.player
    cross join lateral public.glicko2_rate(
      r.rating, r.rd, r.volatility, b.opp_ratings, b.opp_rds, b.scores
    ) n
  )
  update public.player_ratings r
  set rating = rated.rating, rd = rated.rd, volatility = rated.volatility,
      games = r.games + rated.played
  from rated
  where r.user_id = rated.player;
end;
$$;

-- 5. RPC's voor de app
create or replace function public.create_tournament(p_event_id text, p_format text default 'round_robin')
returns public.tournaments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events;
  v_tournament public.tournaments;
  v_code text;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found or v_event.tag <> 'Toernooi' then
    raise exception 'Dit speelmoment is geen toernooi';
  end if;
  if auth.uid() is null
    or exists (select 1 from public.profiles where id = auth.uid() and banned)
    or not (v_event.created_by is not distinct from auth.uid() or public.is_admin_user(auth.uid())) then
    raise exception 'Alleen de organisator van dit speelmoment mag het toernooi openen';
  end if;

  insert into public.tournaments (event_id, park_id, format, base_boards, created_by)
  select p_event_id, v_event.park_id, p_format, base_boards, auth.uid()
  from public.parks where id = v_event.park_id
  returning * into v_tournament;

  -- Zonder I en O, die lijken te veel op cijfers.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1), '')
  into v_code from generate_series(1, 4);
  insert into public.tournament_checkin_codes (tournament_id, code) values (v_tournament.id, v_code);

  perform public.sync_tournament_participant(p_event_id, r.user_id)
  from public.registrations r where r.event_id = p_event_id;

  update public.tournament_participants
  set role = 'organizer'
  where tournament_id = v_tournament.id and user_id in (auth.uid(), v_event.created_by);

  return v_tournament;
end;
$$;

create or replace function public.set_tournament_format(p_tournament_id uuid, p_format text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  update public.tournaments set format = p_format where id = p_tournament_id;
end;
$$;

create or replace function public.get_checkin_code(p_tournament_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_tournament_organizer(p_tournament_id, auth.uid()) then
    raise exception 'Alleen organisatoren mogen dit';
  end if;
  return (select code from public.tournament_checkin_codes where tournament_id = p_tournament_id);
end;
$$;

create or replace function public.check_in(p_tournament_id uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = auth.uid() and banned) then
    raise exception 'Je account is geblokkeerd';
  end if;
  if not exists (
    select 1 from public.tournaments
    where id = p_tournament_id and status in ('draft', 'open')
  ) then
    raise exception 'Check-in is gesloten; meld je bij de organisator';
  end if;
  if not exists (
    select 1 from public.tournament_checkin_codes
    where tournament_id = p_tournament_id and code = upper(trim(p_code))
  ) then
    raise exception 'Onjuiste check-in code';
  end if;

  update public.tournament_participants set status = 'ready'
  where tournament_id = p_tournament_id and user_id = auth.uid();
  if not found then
    raise exception 'Schrijf je eerst in voor dit toernooi';
  end if;
end;
$$;

create or replace function public.set_participant_status(p_participant_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(
    (select tournament_id from public.tournament_participants where id = p_participant_id),
    array['draft', 'open']
  );
  update public.tournament_participants set status = p_status where id = p_participant_id;
end;
$$;

create or replace function public.add_guest(p_tournament_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_id uuid;
begin
  v_tournament := public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  if exists (
    select 1 from public.tournament_participants
    where tournament_id = p_tournament_id and lower(display_name) = lower(trim(p_name))
  ) then
    raise exception 'Er is al een deelnemer met deze naam';
  end if;

  insert into public.tournament_participants
    (tournament_id, park_id, display_name, is_guest, status)
  values (p_tournament_id, v_tournament.park_id, trim(p_name), true, 'ready')
  returning id into v_id;
  return v_id;
end;
$$;

-- Late instromer: ongespeelde rondes na de huidige ronde worden vervangen door het nieuwe schema.
-- p_participant_id is een bestaande deelnemer, of een nieuw id voor een gast met naam p_guest_name.
create or replace function public.admit_late(
  p_tournament_id uuid,
  p_participant_id uuid,
  p_guest_name text,
  p_games jsonb,
  p_expected_round integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
begin
  v_tournament := public.lock_tournament_as_organizer(p_tournament_id, array['started']);
  if v_tournament.format = 'swiss' then
    raise exception 'Laat instromen is nog niet beschikbaar voor Zwitsers';
  end if;
  if v_tournament.current_round <> p_expected_round then
    raise exception 'Er is intussen een nieuwe ronde begonnen; probeer het opnieuw';
  end if;
  if exists (
    select 1 from public.games
    where tournament_id = p_tournament_id
      and (white_id = p_participant_id or black_id = p_participant_id)
  ) then
    raise exception 'Deze deelnemer staat al in het schema';
  end if;

  if p_guest_name is not null then
    if exists (
      select 1 from public.tournament_participants
      where tournament_id = p_tournament_id and lower(display_name) = lower(trim(p_guest_name))
    ) then
      raise exception 'Er is al een deelnemer met deze naam';
    end if;
    insert into public.tournament_participants
      (id, tournament_id, park_id, display_name, is_guest, status)
    values (p_participant_id, p_tournament_id, v_tournament.park_id, trim(p_guest_name), true, 'ready');
  else
    -- De deelname is bij de start al geteld; alleen een nieuwe check-in telt erbij.
    update public.player_stats s set check_ins = s.check_ins + 1
    from public.tournament_participants p
    where p.id = p_participant_id and p.tournament_id = p_tournament_id and p.status = 'joined'
      and s.user_id = p.user_id and s.park_id = p.park_id;

    update public.tournament_participants set status = 'ready'
    where id = p_participant_id and tournament_id = p_tournament_id;
    if not found then
      raise exception 'Deelnemer niet gevonden';
    end if;
  end if;

  delete from public.games
  where tournament_id = p_tournament_id and round > v_tournament.current_round;
  perform public.insert_tournament_games(v_tournament, p_games, v_tournament.current_round);

  update public.tournaments
  set total_rounds = (select max(round) from public.games where tournament_id = p_tournament_id)
  where id = p_tournament_id;
  perform public.advance_tournament(p_tournament_id);
end;
$$;

create or replace function public.remove_participant(p_participant_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(
    (select tournament_id from public.tournament_participants where id = p_participant_id),
    array['draft', 'open']
  );
  delete from public.tournament_participants where id = p_participant_id and is_guest;
end;
$$;

-- Rol geldt alleen voor dit toernooi.
create or replace function public.set_participant_role(p_participant_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(
    (select tournament_id from public.tournament_participants where id = p_participant_id),
    array['draft', 'open', 'started']
  );
  update public.tournament_participants set role = p_role
  where id = p_participant_id and user_id is not null;
  if not found then
    raise exception 'Alleen spelers met een account kunnen organisator worden';
  end if;
end;
$$;

create or replace function public.set_participant_materials(
  p_participant_id uuid,
  p_brings_pieces boolean,
  p_brings_board boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant public.tournament_participants;
begin
  select * into v_participant from public.tournament_participants where id = p_participant_id;
  if not found or auth.uid() is null or (
    v_participant.user_id is distinct from auth.uid()
    and not public.is_tournament_organizer(v_participant.tournament_id, auth.uid())
  ) then
    raise exception 'Alleen de speler zelf of een organisator mag dit';
  end if;

  update public.tournament_participants
  set brings_pieces = p_brings_pieces, brings_board = p_brings_board
  where id = p_participant_id;

  update public.registrations r
  set has_pieces = p_brings_pieces, brings_board = p_brings_board
  from public.tournaments t
  where t.id = v_participant.tournament_id
    and r.event_id = t.event_id and r.user_id = v_participant.user_id;
end;
$$;

create or replace function public.set_participant_tags(
  p_participant_id uuid,
  p_is_regular boolean,
  p_is_youth boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(
    (select tournament_id from public.tournament_participants where id = p_participant_id),
    array['draft', 'open', 'started', 'finished']
  );
  update public.tournament_participants
  set is_regular = p_is_regular, is_youth = p_is_youth
  where id = p_participant_id;
end;
$$;

-- Bevriest format en geschatte duur; het schema bevat alle spelers die 'ready' zijn.
create or replace function public.start_tournament(
  p_tournament_id uuid,
  p_format text,
  p_games jsonb,
  p_estimated_minutes integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
begin
  v_tournament := public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  if v_tournament.format <> p_format then
    raise exception 'Het format is intussen gewijzigd; probeer het opnieuw';
  end if;
  if v_tournament.format = 'swiss' then
    raise exception 'Zwitserse paring is nog niet beschikbaar';
  end if;
  if (select count(*) from public.tournament_participants
      where tournament_id = p_tournament_id and status = 'ready') < 2 then
    raise exception 'Er zijn minimaal 2 spelers met status ready nodig';
  end if;

  perform public.insert_tournament_games(v_tournament, p_games, 0);

  if exists (
    select 1 from public.tournament_participants p
    where p.tournament_id = p_tournament_id and p.status = 'ready'
      and not exists (
        select 1 from public.games g
        where g.tournament_id = p_tournament_id and (g.white_id = p.id or g.black_id = p.id)
      )
  ) then
    raise exception 'De deelnemerslijst is gewijzigd; probeer het opnieuw';
  end if;

  update public.tournaments
  set status = 'started',
      started_at = now(),
      current_round = 1,
      total_rounds = (select max(round) from public.games where tournament_id = p_tournament_id),
      base_boards = (select base_boards from public.parks where id = v_tournament.park_id),
      estimated_duration_min = p_estimated_minutes
  where id = p_tournament_id;

  insert into public.player_stats (user_id, park_id, participations, check_ins)
  select user_id, park_id, 1, case when status = 'ready' then 1 else 0 end
  from public.tournament_participants
  where tournament_id = p_tournament_id and user_id is not null
  on conflict (user_id, park_id) do update
  set participations = public.player_stats.participations + 1,
      check_ins = public.player_stats.check_ins + excluded.check_ins;
end;
$$;

-- Organisatoren beslissen direct (null wist de uitslag); spelers bevestigen dubbel.
create or replace function public.report_game_result(p_game_id uuid, p_result text)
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
  if p_result not in ('1-0', '0.5-0.5', '0-1') then
    raise exception 'Ongeldige uitslag';
  end if;

  if public.is_tournament_organizer(v_game.tournament_id, auth.uid()) then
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

create or replace function public.finish_tournament(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(p_tournament_id, array['started']);
  update public.tournaments
  set status = 'finished', finished_at = now()
  where id = p_tournament_id;
  perform public.apply_tournament_ratings(p_tournament_id);
end;
$$;

-- 6. Rechten en RLS
do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'is_tournament_organizer', 'lock_tournament_as_organizer', 'sync_tournament_participant',
        'handle_registration_tournament_sync', 'handle_profile_tournament_name',
        'insert_tournament_games', 'advance_tournament', 'glicko2_rate',
        'apply_tournament_ratings', 'create_tournament', 'set_tournament_format', 'get_checkin_code',
        'check_in', 'set_participant_status', 'add_guest', 'admit_late', 'remove_participant',
        'set_participant_role', 'set_participant_materials', 'set_participant_tags',
        'start_tournament', 'report_game_result', 'finish_tournament'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
  end loop;

  for v_function in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'create_tournament', 'set_tournament_format', 'get_checkin_code', 'check_in',
        'set_participant_status', 'add_guest', 'admit_late', 'remove_participant',
        'set_participant_role', 'set_participant_materials', 'set_participant_tags',
        'start_tournament', 'report_game_result', 'finish_tournament'
      )
  loop
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;

alter table public.parks enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_checkin_codes enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.games enable row level security;
alter table public.player_stats enable row level security;
alter table public.player_ratings enable row level security;

revoke all on public.tournament_checkin_codes, public.player_stats, public.player_ratings
  from anon, authenticated;

drop policy if exists "parks_read_all" on public.parks;
create policy "parks_read_all" on public.parks for select using (true);

-- Namen en jeugdlabels zijn alleen zichtbaar voor ingelogde leden.
drop policy if exists "tournaments_read_members" on public.tournaments;
create policy "tournaments_read_members" on public.tournaments
  for select to authenticated using (true);

drop policy if exists "tournament_participants_read_members" on public.tournament_participants;
create policy "tournament_participants_read_members" on public.tournament_participants
  for select to authenticated using (true);

drop policy if exists "games_read_members" on public.games;
create policy "games_read_members" on public.games
  for select to authenticated using (true);

do $$
declare
  v_table text;
begin
  foreach v_table in array array['tournaments', 'tournament_participants', 'games'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
