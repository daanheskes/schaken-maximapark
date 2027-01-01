import { ENGINES, FORMATS } from './formats.ts'
import type { TournamentFormat } from './types.ts'

export interface TimeControl {
  minutes: number
  incrementSeconds: number
  swissRounds: number
}

export const DEFAULT_TIME_CONTROL: TimeControl = {
  minutes: 10,
  incrementSeconds: 0,
  swissRounds: 5,
}

export const describeTimeControl = ({ minutes, incrementSeconds }: TimeControl): string =>
  incrementSeconds === 0
    ? `Bedenktijd: ${minutes} min per speler, zonder increment`
    : `Bedenktijd: ${minutes} min + ${incrementSeconds} sec per zet, per speler`

export const PREVIEW_PLAYER_COUNTS = [4, 6, 8, 12]

export function estimateDurationMinutes(
  format: TournamentFormat,
  playerCount: number,
  boards: number,
  time: TimeControl = DEFAULT_TIME_CONTROL
): number {
  const engine = ENGINES[format]
  const rounds = format === 'swiss' && playerCount >= 2 ? time.swissRounds : engine.roundCount(playerCount)
  if (rounds === 0 || boards < 1) return 0
  const totalShifts = rounds * Math.ceil(Math.floor(playerCount / 2) / boards)
  const gameMinutes = Math.ceil(2 * (time.minutes + (40 * time.incrementSeconds) / 60))
  const playing = totalShifts * engine.gamesPerPairing * gameMinutes
  const changeovers = (totalShifts - 1) * 5
  const coffee = rounds >= 4 ? 10 : 0
  return playing + changeovers + coffee
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} uur` : `${hours} u ${rest} min`
}

/** The longest playable format that is shorter than the chosen one, if that one takes too long. */
export function suggestShorterFormat(
  format: TournamentFormat,
  playerCount: number,
  boards: number,
  availableMinutes: number,
  time: TimeControl = DEFAULT_TIME_CONTROL
): TournamentFormat | null {
  const current = estimateDurationMinutes(format, playerCount, boards, time)
  if (current <= availableMinutes) return null
  const shorter = FORMATS.filter((key) => ENGINES[key].implemented && key !== format)
    .map((key) => ({ key, minutes: estimateDurationMinutes(key, playerCount, boards, time) }))
    .filter((option) => option.minutes < current)
    .sort((a, b) => b.minutes - a.minutes)
  return shorter[0]?.key ?? null
}
