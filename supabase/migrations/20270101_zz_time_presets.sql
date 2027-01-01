-- Standaardtijden zoals 3 min en 10 min hebben geen increment.
alter table public.tournaments alter column increment_seconds set default 0;

create or replace function public.set_tournament_settings(p_tournament_id uuid, p_minutes integer, p_increment_seconds integer, p_swiss_rounds integer)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public.lock_tournament_as_organizer(p_tournament_id, array['draft', 'open']);
  if p_minutes is null or p_minutes not between 1 and 15
    or p_increment_seconds is null or p_increment_seconds not between 0 and 15
    or p_swiss_rounds is null or p_swiss_rounds < 1 then
    raise exception 'Ongeldige toernooi-instellingen';
  end if;
  update public.tournaments set time_minutes = p_minutes, increment_seconds = p_increment_seconds,
    swiss_rounds = p_swiss_rounds where id = p_tournament_id;
end;
$$;

notify pgrst, 'reload schema';
