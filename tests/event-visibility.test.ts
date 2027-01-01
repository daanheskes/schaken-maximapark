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
  } finally {
    await db.close()
  }
})
