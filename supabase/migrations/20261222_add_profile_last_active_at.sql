alter table public.profiles add column if not exists last_active_at timestamptz;

update public.profiles
set last_active_at = updated_at
where last_active_at is null;

create index if not exists profiles_last_active_at_idx
  on public.profiles (last_active_at desc);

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
