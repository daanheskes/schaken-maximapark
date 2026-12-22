create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  rating text not null default 'Beginner' check (rating in ('Beginner', 'Gevorderd', 'Expert')),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by everyone"
  on public.profiles for select using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update using (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nickname, rating)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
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

create table if not exists public.registrations (
  event_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  has_pieces boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.registrations enable row level security;

create policy "Registrations are readable by everyone"
  on public.registrations for select using (true);

create policy "Users can add their own registration"
  on public.registrations for insert with check (auth.uid() = user_id);

create policy "Users can update their own registration"
  on public.registrations for update using (auth.uid() = user_id);

create policy "Users can remove their own registration"
  on public.registrations for delete using (auth.uid() = user_id);
