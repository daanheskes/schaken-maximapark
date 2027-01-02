import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignBoards, showExtraBoardOption } from '../src/lib/tournament/boards.ts'
import { colorBalance } from '../src/lib/tournament/colors.ts'
import { estimateDurationMinutes } from '../src/lib/tournament/estimate.ts'
import { doubleRoundRobinEngine, roundRobinEngine } from '../src/lib/tournament/roundRobin.ts'
import { completedStandingsRounds, computeStandings } from '../src/lib/tournament/standings.ts'
import type { PairedGame, ResultGame } from '../src/lib/tournament/types.ts'

const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)
const key = (g: PairedGame) => [g.whiteId, g.blackId].sort().join('|')

function assertOncePerRound(games: PairedGame[], ids: string[]) {
  for (const round of new Set(games.map((g) => g.round))) {
    const seats = games.filter((g) => g.round === round && g.matchIndex === 1).flatMap((g) => [g.whiteId, g.blackId])
    assert.deepEqual(seats.filter(Boolean).sort(), [...ids].sort(), `round ${round}`)
  }
}

function assertComplete(games: PairedGame[], n: number, perPair: number) {
  const counts = new Map<string, number>()
  for (const g of games) if (g.blackId) counts.set(key(g), (counts.get(key(g)) ?? 0) + 1)
  assert.equal(counts.size, (n * (n - 1)) / 2)
  assert.ok([...counts.values()].every((c) => c === perPair))
}

test('round robin: everyone meets once, colours differ at most 1, BYE rotates', () => {
  for (let n = 2; n <= 24; n++) {
    const ids = players(n)
    const games = roundRobinEngine.createSchedule(ids)
    assertComplete(games, n, 1)
    assertOncePerRound(games, ids)
    for (const value of colorBalance(games).values()) assert.ok(Math.abs(value) <= 1, `n=${n} balance ${value}`)
    const byes = games.filter((g) => g.blackId === null).map((g) => g.whiteId)
    assert.deepEqual(byes.sort(), n % 2 === 1 ? [...ids].sort() : [])
  }
})

test('double round robin: two separate half competitions with swapped colours', () => {
  for (let n = 2; n <= 13; n++) {
    const ids = players(n)
    const games = doubleRoundRobinEngine.createSchedule(ids)
    const halfRounds = roundRobinEngine.roundCount(n)
    const secondHalf = games.filter((g) => g.round > halfRounds)
    const firstHalf = games.filter((g) => g.round <= halfRounds)

    assertComplete(games, n, 2)
    for (const value of colorBalance(games).values()) assert.equal(value, 0)
    assert.equal(firstHalf.length + secondHalf.length, games.length)
    for (const first of firstHalf) {
      if (first.blackId === null) continue
      const returnGame = secondHalf.find((g) =>
        g.blackId !== null &&
        g.round === first.round + halfRounds &&
        g.whiteId === first.blackId &&
        g.blackId === first.whiteId
      )
      assert.ok(returnGame, `missing return game for ${key(first)} in round ${first.round + halfRounds}`)
    }
    for (const round of new Set(games.map((g) => g.round))) {
      const seats = games.filter((g) => g.round === round).flatMap((g) => [g.whiteId, g.blackId])
      assert.deepEqual(seats.filter(Boolean).sort(), n % 2 === 0 ? [...ids].sort() : [...ids, null].filter(Boolean).sort())
    }
  }
})

test('late entrant: played rounds stay, everyone still meets exactly once', () => {
  for (const [engine, perPair] of [[roundRobinEngine, 1], [doubleRoundRobinEngine, 2]] as const) {
    for (let n = 3; n <= 14; n++) {
      for (let locked = 1; locked <= engine.roundCount(n); locked++) {
        const lockedGames = engine.createSchedule(players(n)).filter((g) => g.round <= locked)
        const snapshot = JSON.stringify(lockedGames)
        const ids = players(n + 1)
        const added = engine.rescheduleAfter(ids, lockedGames, locked)
        const all = [...lockedGames, ...added]

        assert.equal(JSON.stringify(lockedGames), snapshot)
        assert.ok(added.every((g) => g.round > locked))
        assertComplete(all, n + 1, perPair)
        assertOncePerRound(added, ids)
        for (const value of colorBalance(all).values()) {
          assert.ok(Math.abs(value) <= (perPair === 2 ? 0 : 2), `n=${n} locked=${locked} balance ${value}`)
        }
      }
    }
  }
})

test('boards: 16 players on 7 boards queue one pairing; a brought board removes the queue', () => {
  const games = roundRobinEngine.createSchedule(players(16)).filter((g) => g.round === 1)
  const queued = assignBoards(games, { baseBoards: 7, extraBoardOwnerIds: [] })
  assert.equal(queued.filter((g) => g.shift === 2).length, 1)
  assert.ok(queued.every((g) => (g.boardNumber as number) <= 7))

  const extended = assignBoards(games, { baseBoards: 7, extraBoardOwnerIds: ['p3'] })
  assert.ok(extended.every((g) => g.shift === 1))
  assert.deepEqual(extended.filter((g) => g.boardOwnerId).map((g) => [g.boardNumber, g.boardOwnerId]), [[8, 'p3']])
})

test('extra board option is shown only for 16 through 20 players', () => {
  for (const count of [0, 14, 15, 21, 22]) assert.equal(showExtraBoardOption(count), false, `n=${count}`)
  for (const count of [16, 17, 18, 19, 20]) assert.equal(showExtraBoardOption(count), true, `n=${count}`)
})

test('estimate grows with players and format, shrinks with extra boards', () => {
  assert.equal(estimateDurationMinutes('round_robin', 4, 7), 70)
  assert.ok(estimateDurationMinutes('double_round_robin', 4, 7) > 70)
  assert.ok(estimateDurationMinutes('round_robin', 16, 8) < estimateDurationMinutes('round_robin', 16, 7))
  assert.equal(estimateDurationMinutes('round_robin', 0, 7), 0)
})

test('duration uses Swiss round count, time control, board shifts and 40 increments per player', () => {
  const control = { minutes: 5, incrementSeconds: 3, swissRounds: 3 }
  assert.equal(estimateDurationMinutes('swiss', 4, 2, control), 52)
  assert.equal(estimateDurationMinutes('swiss', 4, 1, control), 109)
  assert.equal(estimateDurationMinutes('swiss', 4, 2, { ...control, swissRounds: 4 }), 81)
  assert.ok(estimateDurationMinutes('swiss', 4, 2, { ...control, incrementSeconds: 15 }) > 52)
  assert.equal(estimateDurationMinutes('swiss', 4, 2, { ...control, minutes: 10, incrementSeconds: 0 }), 70)
})

test('Swiss byes score one point without changing the existing competition scoring', () => {
  const bye: ResultGame[] = [{ round: 1, matchIndex: 1, whiteId: 'a', blackId: null, result: 'bye' }]
  assert.equal(computeStandings(['a'], {}, bye, 1)[0].points, 1)
  assert.equal(computeStandings(['a'], {}, bye)[0].points, 0)
})

test('standings: points, W-D-L, Sonneborn-Berger and BYE', () => {
  const games: ResultGame[] = [
    { round: 1, matchIndex: 1, whiteId: 'a', blackId: 'b', result: '0-1' },
    { round: 1, matchIndex: 1, whiteId: 'c', blackId: null, result: 'bye' },
    { round: 2, matchIndex: 1, whiteId: 'c', blackId: 'a', result: '0-1' },
    { round: 3, matchIndex: 1, whiteId: 'b', blackId: 'c', result: '0.5-0.5' },
  ]
  const rows = computeStandings(['a', 'b', 'c'], { a: 'A', b: 'B', c: 'C' }, games)
  assert.deepEqual(rows.map((r) => [r.playerId, r.points, r.sb]), [['b', 1.5, 1.25], ['a', 1, 0.5], ['c', 0.5, 0.75]])
  assert.deepEqual([rows[2].wins, rows[2].draws, rows[2].losses], [0, 1, 1])
  assert.deepEqual(rows[2].rounds[0].marks, ['BYE'])
})

test('historical standings exclude later results and calculate tiebreaks at the selected round', () => {
  const games: ResultGame[] = [
    { round: 1, matchIndex: 1, whiteId: 'a', blackId: 'b', result: '1-0' },
    { round: 1, matchIndex: 2, whiteId: 'b', blackId: 'a', result: '0.5-0.5' },
    { round: 1, matchIndex: 1, whiteId: 'c', blackId: null, result: 'bye' },
    { round: 2, matchIndex: 1, whiteId: 'b', blackId: 'c', result: '1-0' },
  ]
  const names = { a: 'A', b: 'B', c: 'C' }
  const first = computeStandings(['a', 'b', 'c'], names, games, 1, 1)
  assert.deepEqual(first.map((r) => [r.playerId, r.points, r.sb]), [['a', 1.5, 0.75], ['c', 1, 0], ['b', 0.5, 0.75]])
  assert.deepEqual(first[0].rounds, [{ round: 1, marks: ['1', '½'] }])
  const latest = computeStandings(['a', 'b', 'c'], names, games, 1)
  assert.deepEqual(latest.map((r) => [r.playerId, r.points]), [['a', 1.5], ['b', 1.5], ['c', 1]])
})

test('only fully confirmed rounds are available, including Swiss rounds not yet scheduled', () => {
  const games = [
    { round: 1, status: 'confirmed' as const },
    { round: 2, status: 'confirmed' as const },
    { round: 2, status: 'pending' as const },
    { round: 3, status: 'confirmed' as const },
  ]
  assert.deepEqual(completedStandingsRounds(games, 2, 4), [1])
  assert.deepEqual(completedStandingsRounds([{ round: 1, status: 'disputed' }], 1, 1), [])
  assert.deepEqual(completedStandingsRounds(games.map((game) => ({ ...game, status: 'confirmed' as const })), 3, 3), [1, 2, 3])
})

test('position changes compare each selected or live round to its actual previous standings', () => {
  const games: ResultGame[] = [
    { round: 1, matchIndex: 1, whiteId: 'a', blackId: 'b', result: '1-0' },
    { round: 1, matchIndex: 1, whiteId: 'c', blackId: null, result: 'bye' },
    { round: 2, matchIndex: 1, whiteId: 'b', blackId: 'c', result: '1-0' },
    { round: 2, matchIndex: 1, whiteId: 'd', blackId: 'a', result: '1-0' },
    { round: 3, matchIndex: 1, whiteId: 'a', blackId: 'b', result: null },
  ]
  const names = { a: 'A', b: 'B', c: 'C', d: 'D' }
  const first = computeStandings(['a', 'b', 'c'], names, games, 1, 1)
  assert.ok(first.every((row) => row.trend === null))
  const second = computeStandings(['a', 'b', 'c', 'd'], names, games, 1, 2)
  assert.deepEqual(second.map(({ playerId, trend }) => [playerId, trend]), [
    ['a', 0], ['b', 1], ['d', null], ['c', -2],
  ])
  const third = computeStandings(['a', 'b', 'c', 'd'], names, games, 1, 3)
  assert.ok(third.every((row) => row.trend === 0))
})
