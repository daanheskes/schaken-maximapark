import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@ui/button'
import { TimeControlPicker } from './TimeControlPicker'
import {
  describeTimeControl,
  estimateDurationMinutes,
  formatDuration,
  PREVIEW_PLAYER_COUNTS,
  suggestShorterFormat,
  type TimeControl,
} from '@/lib/tournament/estimate'
import { ENGINES, FORMAT_INFO, FORMATS } from '@/lib/tournament/formats'
import type { TournamentFormat } from '@/lib/tournament/types'

interface FormatPickerProps {
  format: TournamentFormat
  playerCount: number
  readyCount: number
  boards: number
  availableMinutes: number
  canEdit: boolean
  compact: boolean
  busy: boolean
  time: TimeControl
  onChange: (format: TournamentFormat) => void
  onSettingsChange: (time: TimeControl) => void
}

export function FormatPicker({
  format,
  playerCount,
  readyCount,
  boards,
  availableMinutes,
  canEdit,
  compact,
  busy,
  time,
  onChange,
  onSettingsChange,
}: FormatPickerProps): React.JSX.Element {
  const [rounds, setRounds] = useState(String(time.swissRounds))
  const roundsTimer = useRef<number | null>(null)
  useEffect(() => {
    if (!busy) setRounds(String(time.swissRounds))
  }, [busy, time.swissRounds])
  useEffect(() => {
    const value = Number(rounds)
    if (busy || !canEdit || format !== 'swiss' || !rounds || !Number.isInteger(value) ||
        value < 1 || value > 2147483647 || value === time.swissRounds) return
    roundsTimer.current = window.setTimeout(() => {
      roundsTimer.current = null
      onSettingsChange({ ...time, swissRounds: value })
    }, 600)
    return () => {
      if (roundsTimer.current !== null) window.clearTimeout(roundsTimer.current)
      roundsTimer.current = null
    }
  }, [busy, canEdit, format, onSettingsChange, rounds, time.minutes, time.incrementSeconds, time.swissRounds])
  const minutes = estimateDurationMinutes(format, playerCount, boards, time)
  const shorter = suggestShorterFormat(format, playerCount, boards, availableMinutes, time)
  const tooLong = minutes > availableMinutes
  const roundsValue = Number(rounds)
  const invalidRounds = !rounds || !Number.isInteger(roundsValue) || roundsValue < 1 || roundsValue > 2147483647

  if (compact) {
    return (
      <div className="space-y-1">
        <p className="text-sm text-zinc-400">
          {FORMAT_INFO[format].label} · {describeTimeControl(time)}
          {format === 'swiss' && ` · ${time.swissRounds} rondes`}
          {playerCount >= 2 && ` · ± ${formatDuration(minutes)}`}
        </p>
        {tooLong && <p className="text-xs text-amber-300">Duurt waarschijnlijk langer dan het speelmoment.</p>}
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {canEdit ? (
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Toernooiformat">
          {FORMATS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={format === key}
              disabled={busy}
              onClick={() => onChange(key)}
              className={`rounded-lg border p-2 text-left transition disabled:opacity-60 sm:p-3 ${
                format === key
                  ? 'border-violet-500 bg-violet-950/40'
                  : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
              }`}
            >
              <span className="block text-sm font-semibold text-white">{FORMAT_INFO[key].label}</span>
              <span className="mt-0.5 hidden text-xs text-zinc-400 sm:block">{FORMAT_INFO[key].description}</span>
              {!ENGINES[key].implemented && (
                <span className="mt-1 block text-xs text-amber-300">Binnenkort beschikbaar</span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-zinc-300">
          <span className="font-semibold text-white">{FORMAT_INFO[format].label}</span> ·{' '}
          {FORMAT_INFO[format].description}
        </p>
      )}

      {canEdit && <p className="text-xs text-zinc-400 sm:hidden">{FORMAT_INFO[format].description}</p>}

      {canEdit && <TimeControlPicker time={time} busy={busy} onChange={onSettingsChange} />}

      {canEdit && format === 'swiss' && (
        <div className="text-sm text-zinc-300">
          <label>Aantal rondes <input type="number" min="1" max="2147483647" required value={rounds}
            onChange={(e) => setRounds(e.target.value)} disabled={busy} aria-invalid={invalidRounds}
            onBlur={() => {
              if (!invalidRounds && !busy && roundsValue !== time.swissRounds) {
                if (roundsTimer.current !== null) window.clearTimeout(roundsTimer.current)
                roundsTimer.current = null
                onSettingsChange({ ...time, swissRounds: roundsValue })
              }
            }}
            className="ml-2 w-20 rounded border border-zinc-700 bg-zinc-950 p-1 text-white" /></label>
          {invalidRounds && <p role="alert" className="text-xs text-red-400">Vul een geldig aantal rondes in (1–2147483647).</p>}
        </div>
      )}
      {!canEdit && format === 'swiss' && <p className="text-sm text-zinc-300">{time.swissRounds} rondes</p>}
      <p className="text-sm font-semibold text-white">{describeTimeControl(time)}</p>

      {playerCount >= 2 ? (
        <p className="text-sm text-zinc-300">
          Geschatte duur: <span className="font-semibold text-emerald-300">± {formatDuration(minutes)}</span>
          <span className="text-zinc-500">
            {' '}
            · {playerCount} spelers ({readyCount} aanwezig) · {boards} borden
          </span>
        </p>
      ) : (
        <div>
          <p className="text-xs text-zinc-400">
            Voorbeeld voor {FORMAT_INFO[format].label} op {boards} borden:
          </p>
          <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
            {PREVIEW_PLAYER_COUNTS.map((count) => (
              <div key={count}>
                <dt className="text-[11px] text-zinc-500">{count} spelers</dt>
                <dd className="text-sm font-semibold text-zinc-100">
                  {formatDuration(estimateDurationMinutes(format, count, boards, time))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-xs text-zinc-500">Schatting op basis van 40 zetten per speler, inclusief wisseltijd en eventuele pauze.</p>

      {tooLong && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-500 pl-2 text-sm text-amber-200">
          <span>
            Dit duurt waarschijnlijk langer dan het speelmoment ({formatDuration(availableMinutes)}).
          </span>
          {canEdit && shorter && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onChange(shorter)}>
              Wissel naar {FORMAT_INFO[shorter].label}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
