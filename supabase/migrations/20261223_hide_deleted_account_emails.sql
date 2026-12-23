drop trigger if exists restore_deleted_account_email_trigger on auth.users;
drop function if exists public.restore_deleted_account_email();
drop table if exists public.deleted_account_emails;

update auth.users u
set email = 'deleted-' || replace(u.id::text, '-', '') || '@deleted.invalid',
    raw_user_meta_data = '{}'::jsonb
from public.profiles p
where p.id = u.id
  and p.nickname = 'Verwijderd';

update auth.identities i
set identity_data = coalesce(i.identity_data, '{}'::jsonb)
  - 'email' - 'name' - 'given_name' - 'family_name' - 'picture'
  - 'avatar_url' - 'full_name'
from public.profiles p
where p.id = i.user_id
  and p.nickname = 'Verwijderd';

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_anonymous_email text;
begin
  if auth.uid() is null then
    raise exception 'Niet aangemeld';
  end if;

  v_anonymous_email := 'deleted-' || replace(auth.uid()::text, '-', '') || '@deleted.invalid';

  update public.profiles
  set nickname = 'Verwijderd',
      rating = 'Beginner',
      updated_at = now()
  where id = auth.uid();

  insert into public.profiles (id, nickname, rating)
  values (auth.uid(), 'Verwijderd', 'Beginner')
  on conflict (id) do update
  set nickname = 'Verwijderd',
      rating = 'Beginner',
      updated_at = now();

  update auth.users
  set email = v_anonymous_email,
      raw_user_meta_data = '{}'::jsonb
  where id = auth.uid();

  update auth.identities
  set identity_data = coalesce(identity_data, '{}'::jsonb)
    - 'email' - 'name' - 'given_name' - 'family_name' - 'picture'
    - 'avatar_url' - 'full_name'
  where user_id = auth.uid();

  delete from public.registrations where user_id = auth.uid();
  update public.event_chat_messages
  set message = 'Een gebruiker heeft zich uitgeschreven.'
  where user_id = auth.uid() and kind = 'withdrawal';
end;
$$;

revoke all on function public.delete_own_account() from public;
revoke all on function public.delete_own_account() from anon;
grant execute on function public.delete_own_account() to authenticated;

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
      case
        when p.nickname = 'Verwijderd' or coalesce(u.email, '') like 'deleted-%@deleted.invalid'
          then null
        else u.email::text
      end as email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (not banned_only or p.banned)
      and (
        normalized = ''
        or position(normalized in lower(coalesce(p.nickname, ''))) > 0
        or (
          p.nickname <> 'Verwijderd'
          and coalesce(u.email, '') not like 'deleted-%@deleted.invalid'
          and position(normalized in lower(coalesce(u.email, ''))) > 0
        )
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
  select
    r.user_id,
    p.nickname::text,
    case
      when p.nickname = 'Verwijderd' or coalesce(u.email, '') like 'deleted-%@deleted.invalid'
        then null
      else u.email::text
    end
  from public.registrations r
  left join public.profiles p on p.id = r.user_id
  left join auth.users u on u.id = r.user_id
  where r.event_id = any(p_event_ids);
end;
$$;

revoke all on function public.admin_list_event_participants(text[]) from public;
revoke all on function public.admin_list_event_participants(text[]) from anon;
grant execute on function public.admin_list_event_participants(text[]) to authenticated;
