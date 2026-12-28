-- 1. Barista-rollen op UUID (zelfde patroon als public.admin_users)
create table if not exists public.barista_users (
  user_id uuid not null,
  created_at timestamp with time zone not null default now(),
  constraint barista_users_pkey primary key (user_id),
  constraint barista_users_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade
) tablespace pg_default;

-- 2. Speelmomenten-tabel (id als text voor aansluiting op bestaande tabellen)
create table if not exists public.events (
  id text not null,
  title text not null default 'Vast wekelijks speelmoment',
  starts_at timestamp with time zone not null,
  duration_minutes integer not null default 120 check (duration_minutes >= 30),
  tag text not null default 'Standaard'
    check (tag in ('Standaard', 'Toernooi', 'Simultaan', 'Workshop', 'Masterclass')),
  visibility text not null default 'private'
    check (visibility in ('private', 'public')),
  created_by uuid null references auth.users (id) on delete set null,
  published_by_admin boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamp with time zone not null default now(),
  constraint events_pkey primary key (id)
) tablespace pg_default;

-- 3. Koffiekar-schakelaar op inschrijvingen
alter table public.registrations
  add column if not exists brings_coffee_cart boolean not null default false;

-- 4. Helper-functies voor RLS & zichtbaarheid
create or replace function public.is_admin_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = p_user_id);
$$;

create or replace function public.is_barista_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.barista_users where user_id = p_user_id);
$$;

-- 5. Server-side guard: alleen barista_users mogen brings_coffee_cart wijzigen
create or replace function public.guard_registrations_barista()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.brings_coffee_cart is distinct from old.brings_coffee_cart then
    if not public.is_barista_user(auth.uid()) then
      raise exception 'Alleen gebruikers met de barista-rol kunnen de koffiekar-optie wijzigen';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists registrations_guard_barista on public.registrations;
create trigger registrations_guard_barista
before update on public.registrations
for each row
execute function public.guard_registrations_barista();

-- 6. Zichtbare evenementen-view (4 spelers + 6 uur voor openbaar user-event; admin direct openbaar)
create or replace view public.visible_events as
select
  e.*,
  coalesce(reg_counts.player_count, 0)::integer as registration_count,
  (
    e.created_by = auth.uid()
    or public.is_admin_user(auth.uid())
    or (
      e.visibility = 'public'
      and (
        e.published_by_admin = true
        or (
          e.starts_at >= now() + interval '6 hours'
          and coalesce(reg_counts.player_count, 0) >= 4
        )
      )
    )
  ) as is_publicly_visible
from public.events e
left join (
  select
    r.event_id,
    count(*) filter (
      where not (r.brings_coffee_cart and public.is_barista_user(r.user_id))
    )::integer as player_count
  from public.registrations r
  group by r.event_id
) reg_counts on reg_counts.event_id = e.id;

-- 7. Toernooitabellen (Swiss + winnaars/verliezers knock-out)
create table if not exists public.tournaments (
  id uuid not null default gen_random_uuid(),
  event_id text not null references public.events (id) on delete cascade,
  format text not null default 'swiss_double_ko',
  phase text not null default 'swiss' check (phase in ('swiss', 'bracket', 'finished')),
  current_round integer not null default 1,
  swiss_rounds integer not null default 3,
  created_at timestamp with time zone not null default now(),
  constraint tournaments_pkey primary key (id),
  constraint tournaments_event_id_key unique (event_id)
);

create table if not exists public.tournament_matches (
  id uuid not null default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  round integer not null,
  bracket text not null check (bracket in ('swiss', 'winners', 'losers', 'grand_final')),
  table_number integer null check (table_number is null or (table_number between 1 and 7)),
  white_user_id uuid null references auth.users (id) on delete set null,
  black_user_id uuid null references auth.users (id) on delete set null,
  white_reported text null check (white_reported in ('1-0', '0.5-0.5', '0-1')),
  black_reported text null check (black_reported in ('1-0', '0.5-0.5', '0-1')),
  result text null check (result in ('1-0', '0.5-0.5', '0-1', 'bye')),
  status text not null default 'pending' check (status in ('pending', 'disputed', 'confirmed')),
  updated_at timestamp with time zone not null default now(),
  constraint tournament_matches_pkey primary key (id)
);

create table if not exists public.tournament_standings (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  swiss_points numeric(4, 1) not null default 0,
  buchholz numeric(6, 2) not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  losses integer not null default 0,
  eliminated_round integer null,
  final_rank integer null,
  constraint tournament_standings_pkey primary key (tournament_id, user_id)
);

-- 8. RPC voor dubbele score-bevestiging + conflict-detectie
create or replace function public.report_tournament_match_result(
  p_match_id uuid,
  p_score text
)
returns public.tournament_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.tournament_matches;
  v_is_white boolean;
  v_is_black boolean;
  v_new_white text;
  v_new_black text;
  v_status text;
  v_result text;
begin
  if p_score not in ('1-0', '0.5-0.5', '0-1') then
    raise exception 'Ongeldige score';
  end if;

  select * into v_match from public.tournament_matches where id = p_match_id for update;
  if not found then
    raise exception 'Partij niet gevonden';
  end if;

  v_is_white := v_match.white_user_id = auth.uid();
  v_is_black := v_match.black_user_id = auth.uid();

  if not (v_is_white or v_is_black) then
    raise exception 'Je bent geen speler in deze partij';
  end if;

  v_new_white := case when v_is_white then p_score else v_match.white_reported end;
  v_new_black := case when v_is_black then p_score else v_match.black_reported end;

  if v_new_white is not null and v_new_black is not null then
    if v_new_white = v_new_black then
      v_status := 'confirmed';
      v_result := v_new_white;
    else
      v_status := 'disputed';
      v_result := null;
    end if;
  else
    v_status := 'pending';
    v_result := null;
  end if;

  update public.tournament_matches
  set
    white_reported = v_new_white,
    black_reported = v_new_black,
    status = v_status,
    result = v_result,
    updated_at = now()
  where id = p_match_id
  returning * into v_match;

  return v_match;
end;
$$;

-- 9. RLS op nieuwe tabellen
alter table public.barista_users enable row level security;
alter table public.events enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.tournament_standings enable row level security;

drop policy if exists "barista_users_read_authenticated" on public.barista_users;
create policy "barista_users_read_authenticated"
  on public.barista_users for select
  to authenticated
  using (true);

drop policy if exists "events_read_visible" on public.events;
create policy "events_read_visible"
  on public.events for select
  using (
    created_by = auth.uid()
    or public.is_admin_user(auth.uid())
    or visibility = 'public'
  );

drop policy if exists "events_insert_authenticated" on public.events;
create policy "events_insert_authenticated"
  on public.events for insert
  to authenticated
  with check (created_by = auth.uid());

drop policy if exists "events_update_owner_or_admin" on public.events;
create policy "events_update_owner_or_admin"
  on public.events for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin_user(auth.uid()));

drop policy if exists "tournaments_read_all" on public.tournaments;
create policy "tournaments_read_all"
  on public.tournaments for select
  using (true);

drop policy if exists "tournaments_admin_write" on public.tournaments;
create policy "tournaments_admin_write"
  on public.tournaments for all
  to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));

drop policy if exists "tournament_matches_read_all" on public.tournament_matches;
create policy "tournament_matches_read_all"
  on public.tournament_matches for select
  using (true);

drop policy if exists "tournament_matches_admin_write" on public.tournament_matches;
create policy "tournament_matches_admin_write"
  on public.tournament_matches for all
  to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));

drop policy if exists "tournament_standings_read_all" on public.tournament_standings;
create policy "tournament_standings_read_all"
  on public.tournament_standings for select
  using (true);

drop policy if exists "tournament_standings_admin_write" on public.tournament_standings;
create policy "tournament_standings_admin_write"
  on public.tournament_standings for all
  to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));