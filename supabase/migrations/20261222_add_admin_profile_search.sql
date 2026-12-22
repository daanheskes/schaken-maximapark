create or replace function public.admin_list_profiles(
  search_term text default '',
  banned_only boolean default false,
  page_number integer default 0,
  page_size integer default 25
)
returns table(
  profile_id uuid,
  profile_nickname text,
  profile_rating text,
  profile_banned boolean,
  profile_last_active_at timestamptz,
  profile_email text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized text;
begin
  if not exists (
    select 1 from public.admin_users
    where user_id = auth.uid()
  ) then
    raise exception 'Geen beheerdersrechten';
  end if;

  normalized := lower(coalesce(search_term, ''));

  return query
  with filtered as (
    select
      p.id,
      p.nickname::text,
      p.rating::text,
      p.banned,
      p.last_active_at,
      u.email::text as email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (not banned_only or p.banned)
      and (
        normalized = ''
        or position(normalized in lower(coalesce(p.nickname, ''))) > 0
        or position(normalized in lower(coalesce(u.email, ''))) > 0
      )
  ), counted as (
    select count(*)::bigint as c from filtered
  )
  select
    f.id,
    f.nickname,
    f.rating,
    f.banned,
    f.last_active_at,
    f.email,
    c.c
  from filtered f
  cross join counted c
  order by f.last_active_at desc nulls last, f.nickname asc
  limit greatest(page_size, 1)
  offset greatest(page_number, 0) * greatest(page_size, 1);
end;
$$;

revoke all on function public.admin_list_profiles(text, boolean, integer, integer) from public;
revoke all on function public.admin_list_profiles(text, boolean, integer, integer) from anon;
grant execute on function public.admin_list_profiles(text, boolean, integer, integer) to authenticated;
