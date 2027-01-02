import { balanceColors } from './colors.ts'
import type { PairedGame, PairingEngine } from './types.ts'

type Pair = [string, string]

const roundRobinRounds = (playerCount: number): number =>
  playerCount < 2 ? 0 : playerCount % 2 === 0 ? playerCount - 1 : playerCount

/** Circle method. With an odd number of players the fixed seat is the BYE, so it rotates. */
function circlePairings(playerIds: string[]): PairedGame[] {
  if (playerIds.length < 2) return []
  const seats: Array<string | null> = [...playerIds]
  if (seats.length % 2 === 1) seats.push(null)
  const n = seats.length
  const ring = n - 1
  const games: PairedGame[] = []
  const add = (round: number, white: string | null, black: string | null) => {
    if (white !== null) games.push({ round, matchIndex: 1, whiteId: white, blackId: black })
    else if (black !== null) games.push({ round, matchIndex: 1, whiteId: black, blackId: null })
  }

  for (let r = 0; r < ring; r++) {
    const rotating = seats[r]
    const fixed = seats[n - 1]
    if (r % 2 === 0) add(r + 1, rotating, fixed)
    else add(r + 1, fixed, rotating)

    for (let i = 1; i < n / 2; i++) {
      const a = seats[(r + i) % ring]
      const b = seats[(r - i + ring) % ring]
      if (i % 2 === 1) add(r + 1, b, a)
      else add(r + 1, a, b)
    }
  }
  return games
}

function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

/** Groups the remaining pairs into as few rounds as possible (randomised greedy matching). */
function packRounds(pairs: Pair[]): Pair[][] {
  const degrees = (list: Pair[]) => {
    const degree = new Map<string, number>()
    for (const pair of list) for (const id of pair) degree.set(id, (degree.get(id) ?? 0) + 1)
    return degree
  }
  const degreeList = [...degrees(pairs).values()]
  const lowerBound = Math.max(0, ...degreeList, Math.ceil(pairs.length / Math.floor(degreeList.length / 2)) || 0)
  const random = seededRandom(1)
  let best: Pair[][] | null = null

  for (let attempt = 0; attempt < 200 && (best === null || best.length > lowerBound); attempt++) {
    const rounds: Pair[][] = []
    let remaining = pairs
    while (remaining.length > 0) {
      const degree = degrees(remaining)
      const ordered = remaining
        .map((pair) => ({
          pair,
          weight: (degree.get(pair[0]) as number) + (degree.get(pair[1]) as number) + random() * (attempt === 0 ? 0 : 2),
        }))
        .sort((a, b) => b.weight - a.weight)
      const busy = new Set<string>()
      const round: Pair[] = []
      for (const { pair } of ordered) {
        if (busy.has(pair[0]) || busy.has(pair[1])) continue
        busy.add(pair[0]).add(pair[1])
        round.push(pair)
      }
      rounds.push(round)
      remaining = remaining.filter((pair) => !round.includes(pair))
    }
    if (best === null || rounds.length < best.length) best = rounds
  }
  return best ?? []
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

function rescheduleSingle(playerIds: string[], lockedGames: PairedGame[], lockedRound: number): PairedGame[] {
  const played = new Set(
    lockedGames.filter((g) => g.blackId !== null).map((g) => pairKey(g.whiteId, g.blackId as string))
  )
  const open: Pair[] = []
  playerIds.forEach((a, i) => {
    for (const b of playerIds.slice(i + 1)) {
      if (!played.has(pairKey(a, b))) open.push([a, b])
    }
  })

  const games: PairedGame[] = []
  packRounds(open).forEach((pairs, index) => {
    const round = lockedRound + index + 1
    for (const [a, b] of pairs) games.push({ round, matchIndex: 1, whiteId: a, blackId: b })
    const busy = new Set(pairs.flat())
    for (const id of playerIds) {
      if (!busy.has(id)) games.push({ round, matchIndex: 1, whiteId: id, blackId: null })
    }
  })
  return games
}

/** Spreads the return round-robin across a second half, with swapped colours. */
function separatedDoubleRoundRobin(playerIds: string[], games: PairedGame[]): PairedGame[] {
  const halfRounds = roundRobinRounds(playerIds.length)
  return [
    ...games,
    ...games.map((game): PairedGame => ({
      ...game,
      round: game.round + halfRounds,
      matchIndex: 1,
      whiteId: game.blackId === null ? game.whiteId : game.blackId,
      blackId: game.blackId === null ? null : game.whiteId,
    })),
  ]
}

function rescheduleDouble(playerIds: string[], lockedGames: PairedGame[], lockedRound: number): PairedGame[] {
  const counts = new Map<string, number>()
  const lockedPairings = new Map<string, PairedGame>()
  for (const game of lockedGames) {
    if (game.blackId === null) continue
    const key = pairKey(game.whiteId, game.blackId)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    lockedPairings.set(key, game)
  }

  const open: Pair[] = []
  playerIds.forEach((a, i) => {
    for (const b of playerIds.slice(i + 1)) {
      const key = pairKey(a, b)
      const count = counts.get(key) ?? 0
      if (count >= 2) continue
      if (count === 1) {
        const locked = lockedPairings.get(key) as PairedGame
        open.push(locked.whiteId === a ? [b, a] : [a, b])
      } else {
        open.push([a, b])
        open.push([b, a])
      }
    }
  })

  const games: PairedGame[] = []
  packRounds(open).forEach((pairs, index) => {
    const round = lockedRound + index + 1
    for (const [a, b] of pairs) games.push({ round, matchIndex: 1, whiteId: a, blackId: b })
    const busy = new Set(pairs.flat())
    for (const id of playerIds) {
      if (!busy.has(id)) games.push({ round, matchIndex: 1, whiteId: id, blackId: null })
    }
  })
  return games
}

export const roundRobinEngine: PairingEngine = {
  format: 'round_robin',
  implemented: true,
  gamesPerPairing: 1,
  roundCount: roundRobinRounds,
  createSchedule: circlePairings,
  rescheduleAfter(playerIds, lockedGames, lockedRound) {
    const games = rescheduleSingle(playerIds, lockedGames, lockedRound)
    balanceColors(games, lockedGames)
    return games
  },
}

export const doubleRoundRobinEngine: PairingEngine = {
  format: 'double_round_robin',
  implemented: true,
  gamesPerPairing: 1,
  roundCount: (playerCount) => roundRobinRounds(playerCount) * 2,
  createSchedule: (playerIds) =>
    separatedDoubleRoundRobin(playerIds, circlePairings(playerIds)),
  rescheduleAfter: (playerIds, lockedGames, lockedRound) => {
    const games = rescheduleDouble(playerIds, lockedGames, lockedRound)
    balanceColors(games, lockedGames)
    return games
  },
}
