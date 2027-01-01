import React, { useState } from 'react'
import { Rocket, Timer, Zap } from 'lucide-react'
import type { TimeControl } from '@/lib/tournament/estimate'

/** [minutes per player, increment in seconds] */
const PRESET_GROUPS = [
  { label: 'Bullet', Icon: Rocket, presets: [[1, 0], [1, 1], [2, 1]] },
  { label: 'Blitz', Icon: Zap, presets: [[3, 0], [3, 2], [5, 0]] },
  { label: 'Rapid', Icon: Timer, presets: [[10, 0], [10, 5], [15, 10]] },
] as const

const presetLabel = (minutes: number, increment: number) =>
  increment === 0 ? `${minutes} min` : `${minutes} + ${increment}`

const chip = (selected: boolean) =>
  `rounded-md border px-2 py-2 text-sm font-semibold transition disabled:opacity-60 ${
    selected
      ? 'border-violet-500 bg-violet-950/40 text-white'
      : 'border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-600'
  }`

const selectClass = 'ml-2 rounded border border-zinc-700 bg-zinc-950 p-1 text-white'

interface TimeControlPickerProps {
  time: TimeControl
  busy: boolean
  onChange: (time: TimeControl) => void
}

export function TimeControlPicker({ time, busy, onChange }: TimeControlPickerProps): React.JSX.Element {
  const [customOpen, setCustomOpen] = useState(false)
  const isPreset = PRESET_GROUPS.some((group) =>
    group.presets.some(([m, i]) => m === time.minutes && i === time.incrementSeconds)
  )
  const showCustom = customOpen || !isPreset

  return (
    <div className="space-y-2">
      {PRESET_GROUPS.map(({ label, Icon, presets }) => (
        <div key={label} role="group" aria-label={label}>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Icon className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {label}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {presets.map(([minutes, incrementSeconds]) => {
              const selected =
                !showCustom && minutes === time.minutes && incrementSeconds === time.incrementSeconds
              return (
                <button
                  key={presetLabel(minutes, incrementSeconds)}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => {
                    setCustomOpen(false)
                    onChange({ ...time, minutes, incrementSeconds })
                  }}
                  className={chip(selected)}
                >
                  {presetLabel(minutes, incrementSeconds)}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <button
        type="button"
        aria-pressed={showCustom}
        onClick={() => setCustomOpen((open) => !open)}
        className={`w-full ${chip(showCustom)}`}
      >
        Eigen tijd
      </button>

      {showCustom && (
        <div className="flex flex-wrap gap-3 text-sm text-zinc-300">
          <label>
            Minuten per speler
            <select
              className={selectClass}
              value={time.minutes}
              disabled={busy}
              onChange={(event) => onChange({ ...time, minutes: Number(event.target.value) })}
            >
              {Array.from({ length: 15 }, (_, i) => (
                <option key={i + 1} value={i + 1}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            Seconden per zet
            <select
              className={selectClass}
              value={time.incrementSeconds}
              disabled={busy}
              onChange={(event) => onChange({ ...time, incrementSeconds: Number(event.target.value) })}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i} value={i}>{i}</option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  )
}
