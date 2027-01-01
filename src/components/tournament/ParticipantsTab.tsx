import React, { useState } from 'react'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { Button } from '@ui/button'
import { containsInappropriateName } from '@/lib/utils'
import { ENGINES } from '@/lib/tournament/formats'
import type { TournamentController } from './useTournament'
import type { TournamentParticipant } from './types'

interface ParticipantsTabProps {
  controller: TournamentController
  /** Tournament participants, or the registrations while the tournament is not open yet. */
  participants: TournamentParticipant[]
  userId: string | null
  canManage: boolean
}

const iconButton = 'rounded-md border p-1.5 transition disabled:opacity-50'

export function ParticipantsTab({
  controller,
  participants,
  userId,
  canManage,
}: ParticipantsTabProps): React.JSX.Element {
  const { tournament, games, busy } = controller
  const [guestName, setGuestName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)

  const status = tournament?.status
  const preStart = status === 'open' || status === 'draft'
  const canAddLate = status === 'started' && ENGINES[tournament!.format].implemented &&
    (tournament!.format !== 'swiss' || tournament!.current_round < tournament!.total_rounds)
  const manages = canManage && Boolean(tournament) && status !== 'finished'
  const presentCount = participants.filter((p) => p.status === 'ready').length
  const pieces = participants.filter((p) => p.brings_pieces).length
  const ownBoards = participants.filter((p) => p.brings_board).length
  const inSchedule = new Set(games.flatMap((g) => [g.white_id, g.black_id]))

  const confirmLate = (name: string) =>
    window.confirm(
      `${name} toevoegen? De rondes na ronde ${tournament?.current_round} worden opnieuw ingedeeld. Gespeelde en lopende partijen blijven staan.`
    )

  const submitGuest = async (event: React.FormEvent) => {
    event.preventDefault()
    const name = guestName.trim()
    if (!name) return
    if (containsInappropriateName(name)) {
      setNameError('Kies een andere naam.')
      return
    }
    setNameError(null)
    if (!preStart && !confirmLate(name)) return
    const ok = preStart ? await controller.addGuest(name) : await controller.admitLate(null, name)
    if (ok) setGuestName('')
  }

  const toggleOrganizer = (p: TournamentParticipant) => {
    const organizer = p.role === 'organizer'
    if (organizer && p.user_id === userId && !window.confirm('Jezelf als organisator verwijderen?')) return
    void controller.setRole(p.id, organizer ? 'player' : 'organizer')
  }

  return (
    <div className="space-y-3">
      {manages && (preStart || canAddLate) && (
        <form onSubmit={(event) => void submitGuest(event)}>
          <label htmlFor={`guest-${tournament?.id}`} className="text-xs text-zinc-400">
            {preStart ? 'Gastspeler toevoegen (zonder account)' : 'Late instromer toevoegen als gast'}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={`guest-${tournament?.id}`}
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
              maxLength={16}
              placeholder="Naam"
              className="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-white"
            />
            <Button type="submit" variant="outline" disabled={busy || !guestName.trim()}>
              Toevoegen
            </Button>
          </div>
          {nameError && <p className="mt-1 text-xs text-red-300">{nameError}</p>}
        </form>
      )}

      <div className="text-xs text-zinc-500">
        <p>
          {participants.length} deelnemers
          {tournament && preStart && ` · ${presentCount} aanwezig`}
          {pieces > 0 && ` · ${pieces}× schaakstukken`}
          {ownBoards > 0 && ` · ${ownBoards}× eigen bord`}
        </p>
        {manages && (
          <p>
            {preStart && 'Tik op de status om aanwezigheid te wijzigen. '}
            Met het schild maak je iemand organisator.
          </p>
        )}
      </div>

      <ul className="divide-y divide-zinc-800 border-y border-zinc-800">
        {participants.length === 0 && <li className="py-3 text-sm text-zinc-500">Nog geen deelnemers.</li>}
        {participants.map((p) => {
          const organizer = p.role === 'organizer'
          const present = p.status === 'ready'
          const statusClass = `rounded-full px-2.5 py-1 text-xs font-medium ${
            present ? 'bg-emerald-950 text-emerald-300' : 'bg-zinc-800 text-zinc-400'
          }`
          const statusLabel = present ? 'Aanwezig' : 'Niet gemeld'
          return (
            <li key={p.id} className="flex min-h-11 items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">
                {p.display_name}
                {p.user_id !== null && p.user_id === userId && <span className="text-zinc-500"> (jij)</span>}
                {p.is_guest && <span className="ml-1.5 text-xs text-zinc-500">gast</span>}
                {organizer && <span className="ml-1.5 text-xs text-violet-300">organisator</span>}
              </span>
              {tournament &&
                preStart &&
                (manages ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={present}
                    onClick={() => void controller.setStatus(p.id, present ? 'joined' : 'ready')}
                    className={statusClass}
                  >
                    {statusLabel}
                  </button>
                ) : (
                  <span className={statusClass}>{statusLabel}</span>
                ))}
              {manages && canAddLate && !inSchedule.has(p.id) && p.status !== 'ready' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (confirmLate(p.display_name)) void controller.admitLate(p.id, null)
                  }}
                >
                  Voeg toe
                </Button>
              )}
              {manages && !p.is_guest && (
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={organizer}
                  aria-label={`${p.display_name} organisator`}
                  title={organizer ? 'Verwijder als organisator' : 'Maak organisator'}
                  onClick={() => toggleOrganizer(p)}
                  className={`${iconButton} ${
                    organizer
                      ? 'border-violet-500 bg-violet-950 text-violet-200'
                      : 'border-zinc-700 text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {manages && p.is_guest && preStart && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Gast ${p.display_name} verwijderen`}
                  title="Gast verwijderen"
                  onClick={() => void controller.removeGuest(p.id)}
                  className={`${iconButton} border-zinc-700 text-zinc-500 hover:text-red-300`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
