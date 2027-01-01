import type { PairingEngine } from './types.ts'

// Actual Swiss pairings are generated transactionally in the database.
export const swissEngine: PairingEngine = {
  format: 'swiss',
  implemented: true,
  gamesPerPairing: 1,
  roundCount: (playerCount) =>
    playerCount < 2 ? 0 : Math.min(playerCount - 1, Math.max(3, Math.ceil(Math.log2(playerCount)) + 1)),
  createSchedule: (playerIds) => playerIds.length < 2 ? [] : playerIds.flatMap((id, i) =>
    i % 2 === 0 ? [{ round: 1, matchIndex: 1 as const, whiteId: id, blackId: playerIds[i + 1] ?? null }] : []
  ),
  rescheduleAfter: () => { throw new Error('Zwitserse indelingen worden op de server gemaakt.') },
}
