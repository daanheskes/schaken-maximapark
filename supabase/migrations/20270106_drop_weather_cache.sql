-- Replaced by weather_forecast_cache. The trigger only exists where an earlier
-- version of 20270102 has run.
drop trigger if exists events_invalidate_weather on public.events;
drop function if exists public.invalidate_event_weather();
drop table if exists public.weather_cache;
