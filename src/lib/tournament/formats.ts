import { doubleRoundRobinEngine, roundRobinEngine } from './roundRobin.ts'
import { swissEngine } from './swiss.ts'
import type { PairingEngine, TournamentFormat } from './types.ts'

export const FORMATS: TournamentFormat[] = ['round_robin', 'double_round_robin', 'swiss']

export const FORMAT_INFO: Record<TournamentFormat, { label: string; description: string }> = {
  round_robin: { label: 'Halve competitie', description: 'Iedereen 1× tegen elkaar' },
  double_round_robin: {
    label: 'Hele competitie',
    description: 'Iedereen 2× tegen elkaar, verdeeld over twee halve competities',
  },
  swiss: { label: 'Zwitsers', description: 'Vaste rondes op basis van stand' },
}

export const ENGINES: Record<TournamentFormat, PairingEngine> = {
  round_robin: roundRobinEngine,
  double_round_robin: doubleRoundRobinEngine,
  swiss: swissEngine,
}
