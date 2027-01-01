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
notify pgrst, 'reload schema';
