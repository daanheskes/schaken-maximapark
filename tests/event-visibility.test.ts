import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createServer } from 'vite'

const now = new Date('2027-01-01T12:00:00')

function event(visibility: 'private' | 'public') {
  return {
    id: 'shared-event',
    title: 'Besloten speelmoment',
    startsAt: new Date('2027-01-03T12:00:00'),
    durationMinutes: 120,
    tag: 'Standaard',
    visibility,
    createdBy: 'owner',
    publishedByAdmin: false,
    participants: [],
  }
}

test('direct links and registrations make unpublished events visible', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { canUserSeeEvent } = await server.ssrLoadModule('/src/components/timeline/timeWindow.ts')
    const privateEvent = event('private')
    assert.equal(canUserSeeEvent(privateEvent, now, 'visitor', false), false)
    assert.equal(canUserSeeEvent(privateEvent, now, 'visitor', false, true), true)
    assert.equal(
      canUserSeeEvent({ ...privateEvent, participants: [{ id: 'visitor' }] }, now, 'visitor', false),
      true
    )

    const unpublishedEvent = event('public')
    assert.equal(canUserSeeEvent(unpublishedEvent, now, 'visitor', false), false)
    assert.equal(canUserSeeEvent(unpublishedEvent, now, 'visitor', false, true), true)
  } finally {
    await server.close()
  }
})

test('timeline snapshot allows direct private links and includes events a user registered for', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create schema auth;
      create schema cron;
      create schema net;
      create schema vault;
      create role anon;
      create role authenticated;
      create role service_role;
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      create table net.calls (url text, headers jsonb);
      create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
      returns bigint language plpgsql as $$
      begin
        insert into net.calls values (url, headers);
        return 1;
      end;
      $$;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('app.current_user_id', true), '')::uuid
      $$;
      create function public.is_admin_user(p_user_id uuid) returns boolean language sql stable as $$
        select false
      $$;
      create table public.events (
        id text primary key, title text, starts_at timestamptz, duration_minutes integer, tag text,
        visibility text, created_by uuid, published_by_admin boolean, note text, is_archived boolean,
        deleted_at timestamptz
      );
      create table public.event_settings (event_id text, manual_player_count integer);
      create table public.registrations (
        event_id text, user_id uuid, brings_coffee_cart boolean, has_pieces boolean, has_clock boolean,
        attended boolean
      );
      create table public.barista_users (user_id uuid);
      create table public.profiles (id uuid, nickname text, rating text);
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20270104_shared_event_links.sql', import.meta.url), 'utf8'))
    const weatherMigration = await readFile(new URL('../supabase/migrations/20270109_event_weather_snapshots.sql', import.meta.url), 'utf8')
    await db.exec(weatherMigration
      .replace('create extension if not exists pg_cron;', '')
      .replace('create extension if not exists pg_net with schema extensions;', ''))
    await db.exec(await readFile(new URL('../supabase/migrations/20270110_event_weather_service_access.sql', import.meta.url), 'utf8'))
    const serviceAccess = await db.query<{ allowed: boolean }>(
      "select has_table_privilege('service_role', 'public.events', 'SELECT') as allowed"
    )
    assert.equal(serviceAccess.rows[0].allowed, true)
    await db.query(`
      insert into public.events values (
        'private-event', 'Besloten', '2027-01-03T12:00:00Z', 120, 'Standaard',
        'private', '00000000-0000-0000-0000-000000000001', false, null, false, null
      )
    `)

    const directLink = await db.query(
      'select public.get_timeline_snapshot($1, $2) as snapshot',
      ['private-event', new Date('2027-01-01T00:00:00Z')]
    )
    assert.deepEqual(directLink.rows[0].snapshot.events.map((item: { id: string }) => item.id), ['private-event'])

    const anonymousTimeline = await db.query(
      'select public.get_timeline_snapshot(null, $1) as snapshot',
      [new Date('2027-01-01T00:00:00Z')]
    )
    assert.deepEqual(anonymousTimeline.rows[0].snapshot.events, [])

    await db.exec(`
      insert into public.event_weather_snapshots
        (event_id, starts_at, duration_minutes, hourly, forecast_fetched_at, captured_at)
      values ('private-event', '2027-01-03T12:00:00Z', 120, '{"time":[]}', now(), now())
    `)
    const anonymousWeather = await db.query('select * from public.get_event_weather(null, null)')
    assert.equal(anonymousWeather.rows.length, 0)
    const directWeather = await db.query('select * from public.get_event_weather($1, null)', ['private-event'])
    assert.equal(directWeather.rows.length, 1)

    await db.exec(`update public.events set duration_minutes = 180 where id = 'private-event'`)
    const rescheduledWeather = await db.query('select * from public.get_event_weather($1, null)', ['private-event'])
    assert.equal(rescheduledWeather.rows.length, 0)
    await db.exec(`update public.events set duration_minutes = 120 where id = 'private-event'`)

    await db.query(`select set_config('app.current_user_id', $1, false)`, ['00000000-0000-0000-0000-000000000002'])
    await db.query(
      `insert into public.registrations values (
        'private-event', '00000000-0000-0000-0000-000000000002', false, false, false, false
      )`
    )
    const registeredTimeline = await db.query(
      'select public.get_timeline_snapshot(null, $1) as snapshot',
      [new Date('2027-01-01T00:00:00Z')]
    )
    assert.deepEqual(registeredTimeline.rows[0].snapshot.events.map((item: { id: string }) => item.id), ['private-event'])
    assert.equal(registeredTimeline.rows[0].snapshot.participants[0].user_id, '00000000-0000-0000-0000-000000000002')
    const registeredWeather = await db.query('select * from public.get_event_weather(null, null)')
    assert.equal(registeredWeather.rows.length, 1)

    await db.exec(`
      insert into public.events values (
        'due-event', 'Speelmoment', now(), 120, 'Standaard', 'public',
        null, true, null, false, null
      )
    `)
    await assert.rejects(() => db.exec('select public.schedule_event_weather_refresh()'), /Configure weather_project_url/)
    await db.exec(`
      insert into vault.decrypted_secrets values
        ('weather_project_url', 'https://example.supabase.co'),
        ('weather_anon_key', 'test-key');
      select public.schedule_event_weather_refresh();
    `)
    const calls = await db.query<{ url: string }>('select url from net.calls')
    assert.equal(calls.rows[0].url, 'https://example.supabase.co/functions/v1/refresh-weather')
    await db.exec(`
      insert into public.event_weather_snapshots
        (event_id, starts_at, duration_minutes, hourly, forecast_fetched_at, captured_at)
      select id, starts_at, duration_minutes, '{"time":[]}', now(), now()
      from public.events where id = 'due-event';
      select public.schedule_event_weather_refresh();
    `)
    const afterCapture = await db.query('select url from net.calls')
    assert.equal(afterCapture.rows.length, 1)
  } finally {
    await db.close()
  }
})
