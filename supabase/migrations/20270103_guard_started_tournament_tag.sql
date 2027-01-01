create function public.guard_started_tournament_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if old.tag = 'Toernooi' and new.tag is distinct from old.tag then
    select status into v_status from public.tournaments where event_id = old.id for update;
    if v_status in ('started', 'finished') then
      raise exception 'De tag kan na de start van een toernooi niet meer worden gewijzigd';
    end if;
  end if;
  return new;
end;
$$;

create trigger events_guard_started_tournament_tag before update of tag on public.events
for each row execute function public.guard_started_tournament_tag();

create function public.guard_tournament_start_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tag text;
begin
  if new.status = 'started' and old.status is distinct from new.status then
    select tag into v_tag from public.events where id = new.event_id for update;
    if v_tag is distinct from 'Toernooi' then
      raise exception 'Alleen een speelmoment met de tag Toernooi kan worden gestart';
    end if;
  end if;
  return new;
end;
$$;
create trigger tournaments_guard_start_tag before update of status on public.tournaments
for each row execute function public.guard_tournament_start_tag();
revoke all on function public.guard_started_tournament_tag(), public.guard_tournament_start_tag() from public, anon, authenticated;
notify pgrst, 'reload schema';
