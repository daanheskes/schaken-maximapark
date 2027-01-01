-- Single cached Open-Meteo forecast; the app derives the weather per event from it.
create table if not exists public.weather_forecast_cache (
  cache_key text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

alter table public.weather_forecast_cache enable row level security;

drop policy if exists "Weather forecast is readable by everyone" on public.weather_forecast_cache;
create policy "Weather forecast is readable by everyone"
  on public.weather_forecast_cache for select using (true);

grant select on table public.weather_forecast_cache to anon, authenticated;
revoke insert, update, delete on table public.weather_forecast_cache from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.weather_forecast_cache to service_role;
