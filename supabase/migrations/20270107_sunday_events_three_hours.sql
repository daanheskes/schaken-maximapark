-- The weekly Sunday sessions (pg_cron job "ensure-sunday-events-daily") last 3 hours.
create or replace function public.ensure_sunday_events(p_days_ahead integer default 28)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_day date;
  v_id text;
  v_starts_at timestamptz;
  v_inserted integer := 0;
  v_row_count integer;
begin
  for i in 0..greatest(p_days_ahead, 0) loop
    v_day := (timezone('Europe/Amsterdam', now()))::date + i;

    -- 0 = Sunday
    if extract(dow from v_day) = 0 then
      v_id := format('maximapark-%s-1300', to_char(v_day, 'YYYYMMDD'));
      v_starts_at := ((v_day::text || ' 13:00:00')::timestamp at time zone 'Europe/Amsterdam');

      insert into public.events (
        id, title, starts_at, duration_minutes, tag, visibility, published_by_admin, is_archived
      )
      values (
        v_id, 'Vast wekelijks speelmoment', v_starts_at, 180, 'Standaard', 'public', true, false
      )
      on conflict (id) do nothing;

      get diagnostics v_row_count = row_count;
      v_inserted := v_inserted + v_row_count;
    end if;
  end loop;

  return v_inserted;
end;
$function$;

update public.events
set duration_minutes = 180
where id like 'maximapark-%-1300'
  and starts_at > now()
  and duration_minutes = 120;
