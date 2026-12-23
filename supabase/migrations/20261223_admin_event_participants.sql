create or replace function public.admin_list_event_participants(p_event_ids text[])
returns table(participant_id uuid, participant_nickname text, participant_email text)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Geen beheerdersrechten';
  end if;

  return query
  select r.user_id, p.nickname::text, u.email::text
  from public.registrations r
  left join public.profiles p on p.id = r.user_id
  left join auth.users u on u.id = r.user_id
  where r.event_id = any(p_event_ids);
end;
$$;

revoke all on function public.admin_list_event_participants(text[]) from public;
revoke all on function public.admin_list_event_participants(text[]) from anon;
grant execute on function public.admin_list_event_participants(text[]) to authenticated;
