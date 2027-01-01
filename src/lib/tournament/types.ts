export type TournamentFormat = 'round_robin' | 'double_round_robin' | 'swiss'
export type TournamentStatus = 'draft' | 'open' | 'started' | 'finished'
export type GameResult = '1-0' | '0.5-0.5' | '0-1' | 'bye'
export type Color = 'white' | 'black'

/** A pairing without board. `blackId: null` means that `whiteId` has a BYE. */
export interface PairedGame {
  round: number
  matchIndex: 1 | 2
  whiteId: string
  blackId: string | null
}

export interface ScheduledGame extends PairedGame {
  shift: number
  boardNumber: number | null
  boardOwnerId: string | null
}

export interface ResultGame extends PairedGame {
  result: GameResult | null
}

export interface PairingEngine {
  format: TournamentFormat
  implemented: boolean
  /** Games between the same two players that are played back to back. */
  gamesPerPairing: 1 | 2
  roundCount(playerCount: number): number
  createSchedule(playerIds: string[]): PairedGame[]
  /**
   * Games for all rounds after `lockedRound` so that a late entrant is included.
   * `lockedGames` (rounds up to and including `lockedRound`) are never changed.
   */
  rescheduleAfter(playerIds: string[], lockedGames: PairedGame[], lockedRound: number): PairedGame[]
}
