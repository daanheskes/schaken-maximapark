-- A snapshot is tied to the event's start and duration, so rescheduling does not
-- overwrite an earlier observation or attach it to the wrong occurrence.
create table public.event_weather_snapshots (
  event_id text not null references public.events(id) on delete cascade,
  starts_at timestamptz not null,
  duration_minutes integer not null,
  hourly jsonb not null,
  forecast_fetched_at timestamptz not null,
  captured_at timestamptz not null,
  primary key (event_id, starts_at, duration_minutes)
);

alter table public.event_weather_snapshots enable row level security;
revoke all on public.event_weather_snapshots from anon, authenticated;
grant select, insert on public.event_weather_snapshots to service_role;

-- Use the same visibility rules as the timeline, including direct event links.
create function public.get_event_weather(
  p_selected_event_id text default null,
  p_lookback_cutoff timestamptz default null
)
returns table (
  event_id text, starts_at timestamptz, duration_minutes integer, hourly jsonb,
  forecast_fetched_at timestamptz, captured_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select s.event_id, s.starts_at, s.duration_minutes, s.hourly, s.forecast_fetched_at, s.captured_at
  from jsonb_array_elements(
    public.get_timeline_snapshot(p_selected_event_id, p_lookback_cutoff)->'events'
  ) item
  join public.events e on e.id = item->>'id'
  join public.event_weather_snapshots s
    on s.event_id = e.id and s.starts_at = e.starts_at and s.duration_minutes = e.duration_minutes;
$$;
revoke all on function public.get_event_weather(text, timestamptz) from public;
grant execute on function public.get_event_weather(text, timestamptz) to anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- The URL and publishable key are configured in Vault during deployment.
create function public.schedule_event_weather_refresh()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_url text;
  v_key text;
begin
  if not exists (
    select 1 from public.events e
    where e.starts_at <= now() and e.starts_at >= now() - interval '1 hour'
      and not e.is_archived and e.deleted_at is null
      and not exists (
        select 1 from public.event_weather_snapshots s
        where s.event_id = e.id and s.starts_at = e.starts_at and s.duration_minutes = e.duration_minutes
      )
  ) then
    return;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'weather_project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'weather_anon_key';
  if v_url is null or v_key is null then
    raise exception 'Configure weather_project_url and weather_anon_key in Supabase Vault';
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/refresh-weather',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key, 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
revoke all on function public.schedule_event_weather_refresh() from public, anon, authenticated;

select cron.schedule(
  'capture-event-weather',
  '* * * * *',
  'select public.schedule_event_weather_refresh()'
);
