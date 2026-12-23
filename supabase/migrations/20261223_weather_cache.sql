create table if not exists public.weather_cache (
  event_id text primary key,
  event_date date not null,
  weather jsonb not null,
  fetched_at timestamptz not null default now()
);

alter table public.weather_cache enable row level security;

drop policy if exists "Weather cache is readable by everyone" on public.weather_cache;
create policy "Weather cache is readable by everyone"
  on public.weather_cache for select using (true);

grant select on table public.weather_cache to anon, authenticated;
revoke insert, update, delete on table public.weather_cache from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.weather_cache to service_role;
