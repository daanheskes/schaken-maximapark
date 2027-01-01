create or replace function public.get_tournament_public_settings(p_event_id text)
returns table (format text, time_minutes integer, increment_seconds integer, swiss_rounds integer)
language sql stable security definer set search_path = public
as $$
  select t.format, t.time_minutes, t.increment_seconds, t.swiss_rounds
  from public.tournaments t
  join public.visible_events e on e.id = t.event_id
  join public.events ev on ev.id = t.event_id
  where t.event_id = p_event_id and ev.deleted_at is null and e.is_publicly_visible;
$$;
notify pgrst, 'reload schema';
