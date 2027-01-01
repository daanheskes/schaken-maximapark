import type { PairedGame, ScheduledGame } from './types.ts'

export interface BoardSupply {
  baseBoards: number
  /** One entry per extra board that a player brings. */
  extraBoardOwnerIds: string[]
}

export function showExtraBoardOption(playerCount: number): boolean {
  return playerCount >= 16 && playerCount <= 20
}

/**
 * Places every pairing on a board. Pairings that do not fit wait for the next shift.
 * Both games of a double pairing stay on the same board.
 */
export function assignBoards(games: PairedGame[], supply: BoardSupply): ScheduledGame[] {
  const capacity = supply.baseBoards + supply.extraBoardOwnerIds.length
  if (capacity < 1) throw new Error('Er is minimaal 1 bord nodig.')

  const rounds = new Map<number, Map<string, PairedGame[]>>()
  for (const game of games) {
    const pairings = rounds.get(game.round) ?? new Map<string, PairedGame[]>()
    const key = [game.whiteId, game.blackId ?? ''].sort().join('|')
    pairings.set(key, [...(pairings.get(key) ?? []), game])
    rounds.set(game.round, pairings)
  }

  return [...rounds.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([round, pairings]) => {
      const units = [...pairings.values()]
      const playing = units.filter((unit) => unit[0].blackId !== null)
      // Rotate so that it is not always the same pairing that has to wait.
      const offset = playing.length > capacity ? ((round - 1) * (playing.length - capacity)) % playing.length : 0
      const ordered = [...playing.slice(offset), ...playing.slice(0, offset)]
      const placed = ordered.flatMap((unit, index) => {
        const boardNumber = (index % capacity) + 1
        const boardOwnerId = supply.extraBoardOwnerIds[boardNumber - supply.baseBoards - 1] ?? null
        const shift = Math.floor(index / capacity) + 1
        return unit.map((game) => ({ ...game, shift, boardNumber, boardOwnerId }))
      })
      const byes = units
        .filter((unit) => unit[0].blackId === null)
        .flat()
        .map((game) => ({ ...game, shift: 1, boardNumber: null, boardOwnerId: null }))
      return [...placed, ...byes]
    })
}

export function boardLabel(boardNumber: number | null, ownerName?: string | null): string {
  if (boardNumber === null) return 'Geen bord'
  return ownerName ? `Bord ${boardNumber} (eigen bord van ${ownerName})` : `Bord ${boardNumber}`
}
