create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  rating text not null default 'Beginner' check (rating in ('Beginner', 'Gevorderd', 'Expert')),
  banned boolean not null default false,
  last_active_at timestamptz,
  updated_at timestamptz not null default now()
);

update public.profiles
set nickname = left(nickname, 16)
where char_length(nickname) > 16;

alter table public.profiles drop constraint if exists profiles_nickname_length_check;
alter table public.profiles add constraint profiles_nickname_length_check check (char_length(nickname) <= 16);

alter table public.profiles add column if not exists banned boolean not null default false;
alter table public.profiles add column if not exists last_active_at timestamptz;
update public.profiles
set last_active_at = updated_at
where last_active_at is null;

create table if not exists public.profile_nickname_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  changed_at timestamptz not null default now()
);

create index if not exists profile_nickname_changes_user_changed_at_idx
  on public.profile_nickname_changes (user_id, changed_at desc);

alter table public.profile_nickname_changes enable row level security;
revoke all on table public.profile_nickname_changes from public, anon, authenticated;

create or replace function public.nickname_change_status()
returns table(changes_last_24h integer, next_change_allowed_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
  v_third_newest timestamptz;
begin
  if v_user_id is null then
    changes_last_24h := 0;
    next_change_allowed_at := null;
    return next;
  end if;

  select count(*)
    into v_count
  from public.profile_nickname_changes
  where user_id = v_user_id
    and changed_at > now() - interval '24 hours';

  if v_count >= 3 then
    select changed_at
      into v_third_newest
    from public.profile_nickname_changes
    where user_id = v_user_id
      and changed_at > now() - interval '24 hours'
    order by changed_at desc
    offset 2
    limit 1;
  end if;

  changes_last_24h := v_count;
  next_change_allowed_at := case
    when v_count >= 3 then v_third_newest + interval '24 hours'
    else null
  end;
  return next;
end;
$$;

revoke all on function public.nickname_change_status() from public, anon;
grant execute on function public.nickname_change_status() to authenticated;

create or replace function public.record_profile_nickname_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if tg_op = 'UPDATE'
     and new.nickname is distinct from old.nickname
     and new.nickname <> 'Verwijderd'
  then
    select count(*)
      into v_count
    from public.profile_nickname_changes
    where user_id = new.id
      and changed_at > now() - interval '24 hours';

    if v_count >= 3 then
      raise exception 'Je kunt maximaal 3 keer per 24 uur je naam wijzigen.';
    end if;

    insert into public.profile_nickname_changes (user_id)
    values (new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists record_profile_nickname_change on public.profiles;
create trigger record_profile_nickname_change
  after update of nickname on public.profiles
  for each row execute function public.record_profile_nickname_change();

create index if not exists profiles_last_active_at_idx
  on public.profiles (last_active_at desc);

alter table public.profiles drop column if exists avatar_url;

drop policy if exists "Avatar files are publicly readable" on storage.objects;
drop policy if exists "Users can upload their avatar" on storage.objects;
drop policy if exists "Users can update their avatar" on storage.objects;
drop policy if exists "Users can delete their avatar" on storage.objects;
delete from storage.objects where bucket_id = 'avatars';
delete from storage.buckets where id = 'avatars';

alter table public.profiles enable row level security;

drop policy if exists "Profiles are readable by everyone" on public.profiles;
create policy "Profiles are readable by everyone"
  on public.profiles for select using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (
    auth.uid() = id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  )
  with check (
    auth.uid() = id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  );

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on table public.admin_users from anon, authenticated;

create table if not exists public.admin_action_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id),
  target_user_id uuid not null references auth.users(id),
  action text not null check (action in ('ban', 'unban')),
  reason text,
  created_at timestamptz not null default now()
);

alter table public.admin_action_audit enable row level security;
revoke all on table public.admin_action_audit from anon, authenticated;

insert into public.admin_users (user_id)
select id from auth.users where lower(email) = lower('daanheskes96@gmail.com')
on conflict do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.mark_profile_active()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles
  set last_active_at = now()
  where id = auth.uid()
    and not banned;
$$;

revoke all on function public.mark_profile_active() from public;
revoke all on function public.mark_profile_active() from anon;
grant execute on function public.mark_profile_active() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nickname, rating, banned, last_active_at)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'given_name'), ''),
      'Anoniem'
    ),
    'Beginner',
    false,
    now()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_anonymous_email text;
begin
  if auth.uid() is null then
    raise exception 'Niet aangemeld';
  end if;

  select u.email into v_email
  from auth.users u
  where u.id = auth.uid();

  v_anonymous_email := 'deleted-' || replace(auth.uid()::text, '-', '') || '@deleted.invalid';

  if v_email is not null and v_email <> v_anonymous_email then
    insert into public.deleted_account_emails(user_id, email)
    values (auth.uid(), v_email)
    on conflict (user_id) do update set email = excluded.email;
  end if;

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

create table if not exists public.deleted_account_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

alter table public.deleted_account_emails enable row level security;
revoke all on table public.deleted_account_emails from public, anon, authenticated;

create or replace function public.restore_deleted_account_email()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
begin
  select d.email into v_email
  from public.deleted_account_emails d
  where d.user_id = new.id;

  if v_email is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and (
       (new.email like 'deleted-%@deleted.invalid'
        and new.last_sign_in_at is not distinct from old.last_sign_in_at)
       or (
         new.email not like 'deleted-%@deleted.invalid'
         and new.email is not distinct from old.email
         and new.last_sign_in_at is not distinct from old.last_sign_in_at
       )
     ) then
    return new;
  end if;

  delete from public.deleted_account_emails where user_id = new.id;

  update auth.users
  set email = v_email
  where id = new.id and email <> v_email;

  update auth.identities
  set identity_data = jsonb_set(
    coalesce(identity_data, '{}'::jsonb),
    '{email}',
    to_jsonb(v_email),
    true
  )
  where user_id = new.id;

  return new;
end;
$$;

drop trigger if exists restore_deleted_account_email_trigger on auth.users;
create trigger restore_deleted_account_email_trigger
  after update of email, last_sign_in_at on auth.users
  for each row execute function public.restore_deleted_account_email();

revoke all on function public.delete_own_account() from public;
revoke all on function public.delete_own_account() from anon;
grant execute on function public.delete_own_account() to authenticated;

insert into public.profiles (id, nickname, rating)
select
  users.id,
  coalesce(
    nullif(trim(users.raw_user_meta_data->>'given_name'), ''),
    'Anoniem'
  ),
  'Beginner'
from auth.users users
on conflict (id) do nothing;

create table if not exists public.registrations (
  event_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  has_pieces boolean not null default false,
  has_clock boolean not null default false,
  attended boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.event_settings (
  event_id text primary key,
  manual_player_count integer,
  updated_at timestamptz not null default now(),
  constraint event_settings_manual_player_count_check
    check (manual_player_count is null or manual_player_count >= 0)
);

alter table public.event_settings enable row level security;

drop policy if exists "Event settings are readable by everyone" on public.event_settings;
create policy "Event settings are readable by everyone"
  on public.event_settings for select using (true);

drop policy if exists "Admins can insert event settings" on public.event_settings;
create policy "Admins can insert event settings"
  on public.event_settings for insert
  with check (public.is_admin());

drop policy if exists "Admins can update event settings" on public.event_settings;
create policy "Admins can update event settings"
  on public.event_settings for update
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.set_event_settings_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists event_settings_set_updated_at on public.event_settings;
create trigger event_settings_set_updated_at
  before update on public.event_settings
  for each row execute function public.set_event_settings_updated_at();

alter table public.registrations enable row level security;

drop policy if exists "Registrations are readable by everyone" on public.registrations;
create policy "Registrations are readable by everyone"
  on public.registrations for select using (true);

drop policy if exists "Users can add their own registration" on public.registrations;
create policy "Users can add their own registration"
  on public.registrations for insert
  with check (
    auth.uid() = user_id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  );

drop policy if exists "Users can update their own registration" on public.registrations;
create policy "Users can update their own registration"
  on public.registrations for update
  using (
    auth.uid() = user_id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  )
  with check (
    auth.uid() = user_id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  );

drop policy if exists "Users can remove their own registration" on public.registrations;
create policy "Users can remove their own registration"
  on public.registrations for delete
  using (
    auth.uid() = user_id
    and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.banned)
  );

drop policy if exists "Admins can update registrations" on public.registrations;
create policy "Admins can update registrations"
  on public.registrations for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can remove registrations" on public.registrations;
create policy "Admins can remove registrations"
  on public.registrations for delete
  using (public.is_admin());

grant usage on schema public to anon, authenticated;
grant select on table public.profiles, public.registrations, public.event_settings to anon, authenticated;
grant insert on table public.profiles to authenticated;
revoke update on table public.profiles from authenticated;
grant update (id, nickname, rating, updated_at) on table public.profiles to authenticated;
grant insert, update, delete on table public.registrations to authenticated;
grant insert, update on table public.event_settings to authenticated;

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
    select p.id, p.nickname::text, p.rating::text, p.banned, p.last_active_at, u.email::text as email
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
  select f.id, f.nickname, f.rating, f.banned, f.last_active_at, f.email, c.c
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

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end;
$$;

notify pgrst, 'reload schema';
