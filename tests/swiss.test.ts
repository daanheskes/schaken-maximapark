import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('Swiss migration advances confirmed rounds atomically and admits late players', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '10000000-0000-0000-0000-000000000001'::uuid $$;
      create table parks (id text primary key, base_boards int not null);
      create table events (id text primary key, deleted_at timestamptz);
      create table visible_events (id text primary key, is_publicly_visible boolean);
      create table tournaments (id uuid primary key default gen_random_uuid(), event_id text, park_id text,
        format text, status text, base_boards int, current_round int default 0, total_rounds int default 0,
        estimated_duration_min int, started_at timestamptz);
      create table tournament_participants (id uuid primary key default gen_random_uuid(), tournament_id uuid,
        park_id text, user_id uuid, display_name text, is_guest boolean default false, status text,
        brings_board boolean default false, created_at timestamptz default now());
      create table games (id uuid primary key default gen_random_uuid(), park_id text, tournament_id uuid, round int,
        match_index int default 1, shift int default 1, board_number int, board_owner_id uuid, white_id uuid, black_id uuid,
        result text, status text default 'pending', white_reported text, black_reported text, updated_at timestamptz default now());
      create table player_stats (user_id uuid, park_id text, participations int, check_ins int, primary key(user_id, park_id));
      create function lock_tournament_as_organizer(p_id uuid, statuses text[]) returns tournaments
      language plpgsql as $$ declare t tournaments; begin select * into t from tournaments where id=p_id for update;
        if not found or not t.status = any(statuses) then raise exception 'invalid'; end if; return t; end $$;
      create function is_tournament_organizer(uuid, uuid) returns boolean language sql as $$ select true $$;
    `)
    const original = await readFile(new URL('../supabase/migrations/20261229_tournament_system.sql', import.meta.url), 'utf8')
    for (const name of ['insert_tournament_games', 'report_game_result']) {
      const start = original.indexOf(`create or replace function public.${name}(`)
      assert.notEqual(start, -1)
      await db.exec(original.slice(start, original.indexOf('$$;', start) + 3))
    }
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_swiss_time_control.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_z_swiss_public_visibility.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_zz_time_presets.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_zzz_result_confirmation.sql', import.meta.url), 'utf8'))
    await db.exec(`
      insert into parks values ('park', 2);
      insert into events values ('event', null), ('private', null), ('deleted', now());
      insert into visible_events values ('event', true), ('private', false), ('deleted', true);
      insert into tournaments (id, event_id, park_id, format, status, base_boards) values
        ('00000000-0000-0000-0000-000000000001', 'event', 'park', 'swiss', 'open', 2),
        ('00000000-0000-0000-0000-000000000003', 'private', 'park', 'swiss', 'open', 2),
        ('00000000-0000-0000-0000-000000000004', 'deleted', 'park', 'swiss', 'open', 2);
      insert into tournament_participants (id, tournament_id, park_id, display_name, status)
      select ('20000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
        '00000000-0000-0000-0000-000000000001', 'park', 'player' || i, 'ready'
      from generate_series(1, 5) i;
      select set_tournament_settings('00000000-0000-0000-0000-000000000001', 5, 3, 4);
    `)
    // Presets without increment must be selectable after an increment was chosen.
    await db.exec(`
      select set_tournament_settings('00000000-0000-0000-0000-000000000001', 5, 0, 4);
      select set_tournament_settings('00000000-0000-0000-0000-000000000001', 5, 3, 4);
    `)
    await assert.rejects(() => db.exec("select set_tournament_settings('00000000-0000-0000-0000-000000000001', 16, 3, 4)"), /Ongeldige/)
    await db.exec(`
      select start_tournament('00000000-0000-0000-0000-000000000001', 'swiss', '[]', 0);
    `)
    assert.equal((await db.query("select * from get_tournament_public_settings('missing')")).rows.length, 0)
    assert.equal((await db.query("select * from get_tournament_public_settings('private')")).rows.length, 0)
    assert.equal((await db.query("select * from get_tournament_public_settings('deleted')")).rows.length, 0)
    assert.deepEqual((await db.query("select * from get_tournament_public_settings('event')")).rows[0],
      { format: 'swiss', time_minutes: 5, increment_seconds: 3, swiss_rounds: 4 })
    const tournament = async () => (await db.query<{ current_round: number; estimated_duration_min: number }>("select * from tournaments where event_id = 'event'")).rows[0]
    const games = async () => (await db.query<{ id: string; round: number; black_id: string | null; result: string | null }>('select * from games order by round, white_id')).rows
    assert.equal((await tournament()).estimated_duration_min, 81)
    assert.equal((await tournament()).current_round, 1)
    assert.equal((await games()).filter((g) => g.result === 'bye').length, 1)
    await db.exec(`select admit_late('00000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000001', 'Late', '[]', 1)`)
    for (let round = 1; round <= 4; round++) {
      const current = (await games()).filter((g) => g.round === round)
      assert.equal(current.length, 3)
      const playing = current.filter((g) => g.black_id !== null)
      for (const [index, game] of playing.entries()) {
        await db.query('select report_game_result($1, $2)', [game.id, '1-0'])
        if (index < playing.length - 1) assert.equal((await tournament()).current_round, round)
      }
      assert.equal((await tournament()).current_round, Math.min(round + 1, 4))
    }
    assert.equal((await games()).length, 12)
    const first = (await games()).find((g) => g.round === 1 && g.black_id !== null)!
    await assert.rejects(() => db.query('select report_game_result($1, $2)', [first.id, '0-1']), /vorige Zwitserse ronde/)
    const scores = await db.query<{ points: string }>("select * from swiss_player_scores('00000000-0000-0000-0000-000000000001')")
    assert.equal(scores.rows.reduce((sum, p) => sum + Number(p.points), 0), 12)
    await assert.rejects(() => db.exec(`select admit_late('00000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000002', 'Te laat', '[]', 4)`), /geen ronde meer/)
    await db.exec(`
      insert into tournaments (id, event_id, park_id, format, status, base_boards) values
        ('00000000-0000-0000-0000-000000000002', 'competition', 'park', 'round_robin', 'open', 2);
      insert into tournament_participants (id, tournament_id, park_id, display_name, status) values
        ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'park', 'A', 'ready'),
        ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'park', 'B', 'ready');
      select start_tournament('00000000-0000-0000-0000-000000000002', 'round_robin',
        '[{"round":1,"matchIndex":1,"shift":1,"boardNumber":1,"whiteId":"40000000-0000-0000-0000-000000000001","blackId":"40000000-0000-0000-0000-000000000002"}]', 0);
      select report_game_result(id, '0.5-0.5') from games
        where tournament_id = '00000000-0000-0000-0000-000000000002';
    `)
    const competition = (await db.query<{ current_round: number; total_rounds: number; estimated_duration_min: number }>(
      "select * from tournaments where event_id = 'competition'"
    )).rows[0]
    assert.deepEqual([competition.current_round, competition.total_rounds, competition.estimated_duration_min], [1, 1, 20])
    await db.exec(`
      insert into tournaments (id, event_id, park_id, format, status, base_boards, swiss_rounds) values
        ('00000000-0000-0000-0000-000000000005', 'rematch', 'park', 'swiss', 'open', 2, 3);
      insert into tournament_participants (id, tournament_id, park_id, display_name, status) values
        ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'park', 'A', 'ready'),
        ('50000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005', 'park', 'B', 'ready');
      select start_tournament('00000000-0000-0000-0000-000000000005', 'swiss', '[]', 0);
    `)
    for (let round = 1; round <= 3; round++) {
      const current = await db.query<{ id: string }>(
        "select id from games where tournament_id = '00000000-0000-0000-0000-000000000005' and round = $1", [round]
      )
      assert.equal(current.rows.length, 1)
      await db.query('select report_game_result($1, $2)', [current.rows[0].id, '0.5-0.5'])
    }
  } finally {
    await db.close()
  }
})

test('players must agree, including an organizer playing, and only an organizer resolves conflicts', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select current_setting('test.user_id')::uuid $$;
      create table tournaments (id uuid primary key, status text, current_round int, total_rounds int, finished_at timestamptz);
      create table tournament_participants (id uuid primary key, tournament_id uuid, user_id uuid);
      create table games (id uuid primary key, tournament_id uuid, round int, white_id uuid, black_id uuid,
        result text, status text, white_reported text, black_reported text, updated_at timestamptz);
      create function is_tournament_organizer(uuid, uuid) returns boolean language sql as $$
        select $2 = '10000000-0000-0000-0000-000000000001'::uuid $$;
      create function lock_tournament_as_organizer(p_id uuid, statuses text[]) returns tournaments
      language plpgsql as $$ declare t tournaments; begin
        if not is_tournament_organizer(p_id, auth.uid()) then raise exception 'Geen organisator'; end if;
        select * into t from tournaments where id=p_id for update;
        if not found or not t.status = any(statuses) then raise exception 'invalid'; end if; return t; end $$;
      create function advance_tournament(p_id uuid) returns void language sql as $$
        update tournaments t set current_round = current_round + 1
        where id = p_id and current_round < total_rounds and not exists
          (select 1 from games where tournament_id = p_id and round = t.current_round and status <> 'confirmed') $$;
      create function apply_tournament_ratings(uuid) returns void language sql as $$ select $$;
      insert into tournaments values ('00000000-0000-0000-0000-000000000001', 'started', 1, 2, null);
      insert into tournament_participants values
        ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
        ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
      insert into games values
        ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 1,
         '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', null, 'pending', null, null, now());
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_zzz_result_confirmation.sql', import.meta.url), 'utf8'))
    const privileges = await db.query<{ player_rpc: boolean; internal_rpc: boolean }>(`
      select has_function_privilege('authenticated', 'report_player_game_result(uuid,text)', 'execute') as player_rpc,
        has_function_privilege('authenticated', 'submit_tournament_result(uuid,text,boolean)', 'execute') as internal_rpc
    `)
    assert.deepEqual(privileges.rows[0], { player_rpc: true, internal_rpc: false })
    const gameId = '30000000-0000-0000-0000-000000000001'
    const tournamentId = '00000000-0000-0000-0000-000000000001'
    const asUser = async (suffix: string) => db.exec(`select set_config('test.user_id', '10000000-0000-0000-0000-00000000000${suffix}', false)`)
    const game = async () => (await db.query<{ status: string; result: string | null; white_reported: string | null; black_reported: string | null }>(
      'select status, result, white_reported, black_reported from games where id = $1', [gameId]
    )).rows[0]
    const report = async (result: string) => db.query('select report_player_game_result($1, $2)', [gameId, result])

    await asUser('1')
    await report('1-0')
    assert.deepEqual(await game(), { status: 'pending', result: null, white_reported: '1-0', black_reported: null })
    await asUser('2')
    await report('0-1')
    assert.deepEqual(await game(), { status: 'disputed', result: null, white_reported: '1-0', black_reported: '0-1' })
    assert.equal((await db.query<{ current_round: number }>('select current_round from tournaments')).rows[0].current_round, 1)
    await assert.rejects(() => report('1-0'), /organisator/)
    await assert.rejects(() => db.query('select report_game_result($1, $2)', [gameId, '1-0']), /organisator/)
    await asUser('1')
    await assert.rejects(() => report('0-1'), /organisator/)
    await assert.rejects(() => db.query('select report_game_result($1, null)', [gameId]), /Kies een uitslag/)
    await assert.rejects(() => db.query('select finish_tournament($1)', [tournamentId]), /conflicten/)
    await db.query('select report_game_result($1, $2)', [gameId, '0.5-0.5'])
    assert.deepEqual(await game(), { status: 'confirmed', result: '0.5-0.5', white_reported: null, black_reported: null })
    assert.equal((await db.query<{ current_round: number }>('select current_round from tournaments')).rows[0].current_round, 2)

    await db.exec(`update tournaments set current_round = 1;
      update games set status = 'pending', result = null, white_reported = null, black_reported = null`)
    await asUser('1')
    await report('1-0')
    await asUser('2')
    await report('1-0')
    assert.deepEqual(await game(), { status: 'confirmed', result: '1-0', white_reported: '1-0', black_reported: '1-0' })
    await assert.rejects(() => report('0-1'), /staat al vast/)
    await asUser('3')
    await assert.rejects(() => report('1-0'), /geen speler/)
  } finally {
    await db.close()
  }
})

test('late tournament registration, withdrawal protection and event edits', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select current_setting('test.user_id')::uuid $$;
      create table events (id text primary key, title text, starts_at timestamptz, created_by uuid,
        visibility text, published_by_admin boolean, deleted_at timestamptz);
      create table tournaments (id uuid primary key, event_id text unique, status text, park_id text, created_by uuid);
      create table profiles (id uuid primary key, nickname text);
      create table registrations (event_id text, user_id uuid, brings_coffee_cart boolean default false,
        has_pieces boolean default false, brings_board boolean default false, primary key(event_id, user_id));
      create table tournament_participants (id uuid default gen_random_uuid(), tournament_id uuid, park_id text,
        user_id uuid, display_name text, brings_pieces boolean, brings_board boolean, role text,
        status text default 'joined', unique(tournament_id, user_id));
      create table player_stats (user_id uuid, park_id text, participations int, check_ins int, primary key(user_id, park_id));
      create table weather_cache (event_id text primary key);
      create function is_admin_user(uuid) returns boolean language sql as $$ select false $$;
      create function is_barista_user(uuid) returns boolean language sql as $$ select false $$;
      create view visible_events as select e.*, 0::integer as registration_count, true as is_publicly_visible from events e;
      create function post_event_chat_message(p_event_id text, p_message text) returns void
      language sql security definer as $$
        delete from public.registrations where event_id=p_event_id and user_id=auth.uid() and p_message='Ik kom helaas niet meer.' $$;
      create function post_event_chat_message(p_event_id text, p_message text, p_test boolean) returns void
      language sql security definer as $$ select public.post_event_chat_message(p_event_id,p_message) $$;
      create function delete_own_account() returns void language sql security definer as $$
        delete from public.registrations where user_id=auth.uid() $$;
      insert into events values ('live', 'Testtoernooi', now(), '10000000-0000-0000-0000-000000000001', 'public', false, null),
        ('open', 'Ander toernooi', now(), '10000000-0000-0000-0000-000000000001', 'public', true, null);
      insert into tournaments values
        ('00000000-0000-0000-0000-000000000001', 'live', 'started', 'park', '10000000-0000-0000-0000-000000000001'),
        ('00000000-0000-0000-0000-000000000002', 'open', 'open', 'park', '10000000-0000-0000-0000-000000000001');
      insert into profiles values ('10000000-0000-0000-0000-000000000001', 'Organisator'),
        ('10000000-0000-0000-0000-000000000002', 'Late speler');
      insert into registrations(event_id,user_id) select 'live',
        ('20000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1,4) i;
      insert into weather_cache values ('live');
      grant usage on schema public, auth to anon, authenticated;
      grant select, insert, update, delete on registrations to authenticated;
      grant select, update on events to authenticated;
      grant select on tournaments to authenticated;
      alter table events enable row level security;
      create policy event_read on events for select using (true);
      create policy event_edit on events for update using (created_by = auth.uid()) with check (created_by = auth.uid());
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20270101_zzzz_tournament_registration_statuses.sql', import.meta.url), 'utf8'))
    await db.exec(`
      insert into events values ('deleted', 'Verwijderd', now(), null, 'public', true, now());
      insert into tournaments values
        ('00000000-0000-0000-0000-000000000003', 'deleted', 'started', 'park', null);
      set role anon;
    `)
    assert.deepEqual((await db.query("select * from get_tournament_registration_statuses(array['live','deleted'])")).rows,
      [{ event_id: 'live', status: 'started' }])
    await db.exec('reset role')
    await db.exec(await readFile(new URL('../supabase/migrations/20270102_tournament_registration_and_event_edit.sql', import.meta.url), 'utf8'))
    await db.exec("alter table events add column tag text not null default 'Toernooi'")
    await db.exec(await readFile(new URL('../supabase/migrations/20270103_guard_started_tournament_tag.sql', import.meta.url), 'utf8'))
    await db.exec(`
      create function handle_registration_tournament_sync() returns trigger language plpgsql security definer as $$
      begin
        if tg_op='DELETE' then perform public.sync_tournament_participant(old.event_id, old.user_id);
        else perform public.sync_tournament_participant(new.event_id, new.user_id); end if;
        return null;
      end $$;
      create trigger registrations_sync_tournament after insert or update or delete on registrations
      for each row execute function handle_registration_tournament_sync();
      select set_config('test.user_id','10000000-0000-0000-0000-000000000002',false);
      set role authenticated;
    `)
    const statuses = await db.query<{ event_id: string; status: string }>(
      "select * from get_tournament_registration_statuses(array['live'])"
    )
    assert.deepEqual(statuses.rows, [{ event_id: 'live', status: 'started' }])
    await db.exec("insert into registrations(event_id,user_id) values ('live', auth.uid())")
    await db.exec("update registrations set has_pieces=true where event_id='live' and user_id=auth.uid()")
    await db.exec('reset role')
    assert.deepEqual((await db.query('select display_name, status, brings_pieces from tournament_participants')).rows,
      [{ display_name: 'Late speler', status: 'joined', brings_pieces: true }])
    assert.deepEqual((await db.query('select participations, check_ins from player_stats')).rows, [{ participations: 1, check_ins: 0 }])
    await db.exec('set role authenticated')
    await assert.rejects(() => db.exec("delete from registrations where event_id='live' and user_id=auth.uid()"), /Uitschrijven/)
    await assert.rejects(() => db.exec("select post_event_chat_message('live','Ik kom helaas niet meer.')"), /Uitschrijven/)
    await assert.rejects(() => db.exec("select post_event_chat_message('live','Ik kom helaas niet meer.',true)"), /Uitschrijven/)
    await db.exec("insert into registrations(event_id,user_id) values ('open', auth.uid())")
    await db.exec("delete from registrations where event_id='open' and user_id=auth.uid()")
    const forbidden = await db.query("update events set title='Niet toegestaan' where id='live' returning id")
    assert.equal(forbidden.rows.length, 0)
    await db.exec('select delete_own_account()')
    assert.equal((await db.query("select * from registrations where user_id=auth.uid()")).rows.length, 0)
    await db.exec("select set_config('test.user_id','10000000-0000-0000-0000-000000000001',false)")
    await assert.rejects(() => db.exec("update events set tag='Workshop' where id='live'"), /tag kan na de start/)
    await db.exec("update events set tag='Workshop', visibility='private' where id='open'")
    const changed = await db.query("select tag, visibility from events where id='open'")
    assert.deepEqual(changed.rows, [{ tag: 'Workshop', visibility: 'private' }])
    await db.exec('reset role')
    await assert.rejects(() => db.exec("update tournaments set status='started' where event_id='open'"), /tag Toernooi/)
    await db.exec("set role authenticated")
    const edited = await db.query("update events set title='Nieuwe toernooinaam', starts_at=starts_at + interval '1 day' where id='live' returning title")
    assert.deepEqual(edited.rows, [{ title: 'Nieuwe toernooinaam' }])
    await db.exec('reset role')
    assert.equal((await db.query('select * from weather_cache')).rows.length, 0)
    await db.exec("select set_config('test.user_id','10000000-0000-0000-0000-000000000002',false); set role authenticated")
    await db.exec("insert into registrations(event_id,user_id) values ('live',auth.uid())")
    await db.exec("reset role; update tournaments set status='finished' where event_id='live'; set role authenticated")
    await assert.rejects(() => db.exec("delete from registrations where event_id='live' and user_id=auth.uid()"), /Uitschrijven/)
    await db.exec("select set_config('test.user_id','10000000-0000-0000-0000-000000000001',false)")
    await assert.rejects(() => db.exec("update events set tag='Workshop' where id='live'"), /tag kan na de start/)
    await db.exec("select set_config('test.user_id','10000000-0000-0000-0000-000000000003',false)")
    await assert.rejects(() => db.exec("insert into registrations(event_id,user_id) values ('live',auth.uid())"), /afgerond/)
  } finally {
    await db.close()
  }
})
