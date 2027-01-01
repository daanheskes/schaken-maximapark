import type { ResultGame } from './types.ts'

export interface RoundScore {
  round: number
  /** One entry per game: '1', '½', '0', 'BYE' or '·' (not played yet). */
  marks: string[]
}

export interface StandingRow {
  playerId: string
  position: number
  points: number
  wins: number
  draws: number
  losses: number
  /** Sonneborn-Berger */
  sb: number
  /** Places gained or lost since the previous round; null when there is no previous position. */
  trend: number | null
  rounds: RoundScore[]
}

export function completedStandingsRounds(
  games: { round: number; status: 'pending' | 'disputed' | 'confirmed' }[],
  currentRound: number,
  totalRounds: number
): number[] {
  return Array.from({ length: totalRounds }, (_, index) => index + 1).filter((round) => {
    const roundGames = games.filter((game) => game.round === round)
    return round <= currentRound && roundGames.length > 0 && roundGames.every((game) => game.status === 'confirmed')
  })
}

function scoreOf(game: ResultGame, playerId: string): number | null {
  if (game.blackId === null || game.result === null || game.result === 'bye') return null
  if (game.result === '0.5-0.5') return 0.5
  return (game.result === '1-0') === (game.whiteId === playerId) ? 1 : 0
}

function rank(playerIds: string[], names: Record<string, string>, games: ResultGame[], byePoints: number) {
  const rows = playerIds.map((playerId) => {
    const own = games.filter((g) => g.whiteId === playerId || g.blackId === playerId)
    const scores = own.map((game) => ({ game, score: scoreOf(game, playerId) }))
    return {
      playerId,
      points: scores.reduce((sum, item) => sum + (item.game.result === 'bye' ? byePoints : item.score ?? 0), 0),
      wins: scores.filter((item) => item.score === 1).length,
      draws: scores.filter((item) => item.score === 0.5).length,
      losses: scores.filter((item) => item.score === 0).length,
      sb: 0,
      scores,
    }
  })

  const points = new Map(rows.map((row) => [row.playerId, row.points]))
  for (const row of rows) {
    row.sb = row.scores.reduce((sum, { game, score }) => {
      if (score === null) return sum
      const opponent = game.whiteId === row.playerId ? (game.blackId as string) : game.whiteId
      return sum + score * (points.get(opponent) ?? 0)
    }, 0)
  }

  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.sb - a.sb ||
      b.wins - a.wins ||
      (names[a.playerId] ?? '').localeCompare(names[b.playerId] ?? '', 'nl')
  )
}

export function computeStandings(
  playerIds: string[],
  names: Record<string, string>,
  games: ResultGame[],
  byePoints = 0,
  throughRound = Infinity
): StandingRow[] {
  const included = games.filter((g) => g.round <= throughRound)
  const lastRound = Number.isFinite(throughRound)
    ? throughRound
    : Math.max(0, ...included.filter((g) => g.result !== null).map((g) => g.round))
  const previousGames = included.filter((g) => g.round < lastRound)
  const previouslyScheduled = new Set(previousGames.flatMap((g) => [g.whiteId, g.blackId]))
  const previous = new Map(
    rank(playerIds.filter((id) => previouslyScheduled.has(id)), names, previousGames, byePoints)
      .map((row, i) => [row.playerId, i + 1])
  )

  return rank(playerIds, names, included, byePoints).map(({ scores, ...row }, index) => {
    const rounds = new Map<number, string[]>()
    for (const { game, score } of [...scores].sort(
      (a, b) => a.game.round - b.game.round || a.game.matchIndex - b.game.matchIndex
    )) {
      const mark = game.blackId === null ? 'BYE' : score === null ? '·' : score === 0.5 ? '½' : String(score)
      rounds.set(game.round, [...(rounds.get(game.round) ?? []), mark])
    }
    const previousPosition = previous.get(row.playerId)
    return {
      ...row,
      position: index + 1,
      trend: previousPosition === undefined ? null : previousPosition - (index + 1),
      rounds: [...rounds.entries()].map(([round, marks]) => ({ round, marks })),
    }
  })
}
