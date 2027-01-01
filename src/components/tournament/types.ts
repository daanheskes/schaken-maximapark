import type { GameResult, ResultGame, TournamentFormat, TournamentStatus } from '@/lib/tournament/types'

export interface Park {
  id: string
  name: string
  base_boards: number
}

export interface Tournament {
  id: string
  event_id: string
  park_id: string
  format: TournamentFormat
  status: TournamentStatus
  base_boards: number
  current_round: number
  total_rounds: number
  swiss_rounds: number
  time_minutes: number
  increment_seconds: number
  estimated_duration_min: number | null
  created_by: string | null
}

export interface TournamentParticipant {
  id: string
  user_id: string | null
  display_name: string
  is_guest: boolean
  role: 'player' | 'organizer'
  status: 'joined' | 'ready'
  brings_pieces: boolean
  brings_board: boolean
}

export interface Game {
  id: string
  round: number
  match_index: 1 | 2
  shift: number
  board_number: number | null
  board_owner_id: string | null
  white_id: string
  black_id: string | null
  result: GameResult | null
  status: 'pending' | 'disputed' | 'confirmed'
  white_reported: GameResult | null
  black_reported: GameResult | null
}

export type PlayedResult = Exclude<GameResult, 'bye'>

export const RESULT_LABELS: Record<GameResult, string> = {
  '1-0': '1-0',
  '0.5-0.5': '½-½',
  '0-1': '0-1',
  bye: 'BYE',
}

export const toResultGame = (game: Game): ResultGame => ({
  round: game.round,
  matchIndex: game.match_index,
  whiteId: game.white_id,
  blackId: game.black_id,
  result: game.result,
})
