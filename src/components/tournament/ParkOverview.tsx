import React, { useState } from 'react'
import { ParkTableMap } from './ParkTableMap'

export interface BoardPairing {
  board: number
  label: string
}

interface ParkOverviewProps {
  /** Number of boards on the map; boards 8 and 9 are only shown when needed. */
  boards: number
  pairings?: BoardPairing[]
}

/** Map of the park; tapping a board shows who plays there. */
export function ParkOverview({ boards, pairings = [] }: ParkOverviewProps): React.JSX.Element {
  const [selected, setSelected] = useState<number | null>(null)
  const atBoard = pairings.filter((pairing) => pairing.board === selected)

  return (
    <div>
      <ParkTableMap
        activeTable={selected}
        onSelectTable={setSelected}
        enabledTempBoards={[8, 9].filter((n) => n <= boards)}
      />
      {selected !== null && (
        <div className="mt-2 text-sm text-zinc-200" aria-live="polite">
          <span className="font-semibold text-violet-300">Bord {selected}: </span>
          {atBoard.length > 0 ? atBoard.map((pairing) => pairing.label).join(' · ') : 'vrij'}
        </div>
      )}
    </div>
  )
}

export function MapToggle({ open, onToggle }: { open: boolean; onToggle: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="text-sm font-medium text-violet-300 hover:text-violet-200"
    >
      {open ? 'Verberg plattegrond' : 'Toon plattegrond'}
    </button>
  )
}
