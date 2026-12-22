create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  rating text not null default 'Beginner' check (rating in ('Beginner', 'Gevorderd', 'Expert')),
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists avatar_url text;

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Avatar files are publicly readable" on storage.objects;
create policy "Avatar files are publicly readable"
  on storage.objects for select using (bucket_id = 'avatars');

drop policy if exists "Users can upload their avatar" on storage.objects;
create policy "Users can upload their avatar"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their avatar" on storage.objects;
create policy "Users can update their avatar"
  on storage.objects for update
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their avatar" on storage.objects;
create policy "Users can delete their avatar"
  on storage.objects for delete
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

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
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nickname, rating)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'given_name'), ''),
      'Anoniem'
    ),
    'Beginner'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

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
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.registrations enable row level security;

drop policy if exists "Registrations are readable by everyone" on public.registrations;
create policy "Registrations are readable by everyone"
  on public.registrations for select using (true);

drop policy if exists "Users can add their own registration" on public.registrations;
create policy "Users can add their own registration"
  on public.registrations for insert with check (auth.uid() = user_id);

drop policy if exists "Users can update their own registration" on public.registrations;
create policy "Users can update their own registration"
  on public.registrations for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own registration" on public.registrations;
create policy "Users can remove their own registration"
  on public.registrations for delete using (auth.uid() = user_id);

grant usage on schema public to anon, authenticated;
grant select on table public.profiles, public.registrations to anon, authenticated;
grant insert, update on table public.profiles to authenticated;
grant insert, update, delete on table public.registrations to authenticated;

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
