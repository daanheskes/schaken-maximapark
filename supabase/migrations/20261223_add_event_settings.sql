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

grant select on table public.event_settings to anon, authenticated;
grant insert, update on table public.event_settings to authenticated;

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

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'event_settings'
  ) then
    alter publication supabase_realtime add table public.event_settings;
  end if;
end;
$$;
