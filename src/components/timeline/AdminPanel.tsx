import React from 'react'
import { Button } from '@ui/button'
import type { Participant } from './types'

interface AdminPanelProps {
  participants: Participant[]
  isOpen: boolean
  manualCountValue: string
  isSavingCount: boolean
  busyUserId: string | null
  onToggleOpen: () => void
  onManualCountChange: (value: string) => void
  onSaveManualCount: () => void
  onSetAttended: (userId: string, attended: boolean) => void
  onKick: (participant: Participant) => void
  onBan: (participant: Participant) => void
}

export function AdminPanel({
  participants,
  isOpen,
  manualCountValue,
  isSavingCount,
  busyUserId,
  onToggleOpen,
  onManualCountChange,
  onSaveManualCount,
  onSetAttended,
  onKick,
  onBan,
}: AdminPanelProps): React.JSX.Element {
  return (
    <div className="relative mt-4 flex justify-end">
      <Button variant="outline" onClick={onToggleOpen}>
        Beheer
      </Button>
      {isOpen && (
        <div className="absolute bottom-full right-0 z-40 mb-2 grid w-full gap-2 rounded-md border border-zinc-700 bg-zinc-950 p-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
            <h3 className="font-semibold text-white">Beheerpaneel</h3>
            <Button variant="ghost" onClick={onToggleOpen}>
              Sluiten
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2 border-b border-zinc-800 pb-3">
            <label className="grid gap-1 text-xs text-zinc-400">
              Handmatig aantal spelers
              <input
                type="number"
                min="0"
                step="1"
                value={manualCountValue}
                onChange={(e) => onManualCountChange(e.target.value)}
                onBlur={onSaveManualCount}
                className="w-36 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-white"
              />
            </label>
            <Button variant="outline" disabled={isSavingCount} onClick={onSaveManualCount}>
              {isSavingCount ? 'Opslaan...' : 'Aantal opslaan'}
            </Button>
          </div>
          {participants.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 p-2">
              <div className="text-sm text-zinc-300">
                <span className="font-medium text-white">{p.name}</span>
                {p.role === 'barista' && (
                  <span className="ml-2 rounded bg-amber-950 px-1.5 py-0.5 text-xs text-amber-300">☕ koffiekar</span>
                )}
                <button
                  type="button"
                  disabled={busyUserId === p.id}
                  onClick={() => onSetAttended(p.id, !(p.attended ?? false))}
                  className="ml-2 rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-200"
                >
                  {p.attended ? 'aanwezig' : 'niet aanwezig'}
                </button>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" disabled={busyUserId === p.id} onClick={() => onKick(p)}>
                  Kick
                </Button>
                <Button variant="outline" className="border-red-800 text-red-300" disabled={busyUserId === p.id} onClick={() => onBan(p)}>
                  Verbannen
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}