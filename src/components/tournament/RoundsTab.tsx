import React, { useState } from 'react'
import { Button } from '@ui/button'
import { boardLabel } from '@/lib/tournament/boards'
import { ENGINES } from '@/lib/tournament/formats'
import type { TournamentFormat } from '@/lib/tournament/types'
import { MapToggle, ParkOverview } from './ParkOverview'
import type { TournamentController } from './useTournament'
import { RESULT_LABELS, type PlayedResult, type TournamentParticipant } from './types'

interface RoundsTabProps {
  controller: TournamentController
  participants: TournamentParticipant[]
  format: TournamentFormat
  boards: number
  userId: string | null
  canManage: boolean
  /** False when the park has no map, or the player already sees one with their own match. */
  showMap: boolean
  mapOpen: boolean
  onToggleMap: () => void
}

const roundChip = 'shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold'

export function RoundsTab({
  controller,
  participants,
  format,
  boards,
  userId,
  canManage,
  showMap,
  mapOpen,
  onToggleMap,
}: RoundsTabProps): React.JSX.Element {
  const { tournament, games, busy } = controller
  const [selected, setSelected] = useState<number | null>(null)

  if (!tournament || games.length === 0) {
    const schedule =
      participants.length >= 2 && ENGINES[format].implemented
        ? ENGINES[format].createSchedule(participants.map((p) => p.id))
        : []
    const roundCount = format === 'swiss' && participants.length >= 2
      ? tournament?.swiss_rounds ?? controller.publicSettings?.swiss_rounds ?? 5
      : Math.max(0, ...schedule.map((game) => game.round))
    return (
      <div className="space-y-3">
        {roundCount > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label={`${roundCount} rondes verwacht`}>
            {Array.from({ length: Math.min(roundCount, 20) }, (_, i) => (
              <span key={i} className={`${roundChip} border-zinc-800 text-zinc-500`}>
                R{i + 1}
              </span>
            ))}
          </div>
        )}
        <p className="text-sm text-zinc-400">
          {roundCount > 0 ? `Naar verwachting ${roundCount} ${roundCount === 1 ? 'ronde' : 'rondes'}. ` : ''}
          De indeling wordt geloot zodra het toernooi start.
        </p>
        {showMap && (
          <>
            <MapToggle open={mapOpen} onToggle={onToggleMap} />
            {mapOpen && <ParkOverview boards={boards} />}
          </>
        )}
      </div>
    )
  }

  const round = selected ?? tournament.current_round
  const name = (id: string | null) => participants.find((p) => p.id === id)?.display_name ?? 'Speler'
  const myId = participants.find((p) => userId !== null && p.user_id === userId)?.id
  const isMine = (game: { white_id: string; black_id: string | null }) =>
    game.white_id === myId || game.black_id === myId
  const roundGames = games.filter((g) => g.round === round)
  const played = roundGames.filter((g) => g.black_id !== null).sort((a, b) => Number(isMine(b)) - Number(isMine(a)))
  const byes = roundGames.filter((g) => g.black_id === null)
  const editable = canManage && tournament.status === 'started' && round <= tournament.current_round &&
    (format !== 'swiss' || round === tournament.current_round)
  const pairings = played.flatMap((g) =>
    g.board_number === null || g.match_index !== 1
      ? []
      : [{ board: g.board_number, label: `${name(g.white_id)} – ${name(g.black_id)}` }]
  )

  const finish = () => {
    const open = games.filter((g) => g.status !== 'confirmed').length
    const warning = open > 0 ? ` Er zijn nog ${open} partijen zonder uitslag.` : ''
    if (window.confirm(`Toernooi afronden?${warning} Uitslagen kunnen daarna niet meer worden aangepast.`)) {
      void controller.finish()
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Ronde kiezen">
        {Array.from({ length: format === 'swiss' ? tournament.current_round : tournament.total_rounds }, (_, i) => i + 1).map((number) => (
          <button
            key={number}
            type="button"
            aria-pressed={number === round}
            onClick={() => setSelected(number === tournament.current_round ? null : number)}
            className={`${roundChip} ${
              number === round
                ? 'border-violet-500 bg-violet-950/50 text-white'
                : number === tournament.current_round
                  ? 'border-emerald-600 text-emerald-300'
                  : 'border-zinc-800 text-zinc-400'
            }`}
          >
            R{number}
          </button>
        ))}
      </div>

      {format === 'swiss' && round < tournament.total_rounds && <p className="text-xs text-zinc-500">Volgende rondes worden automatisch ingedeeld zodra alle uitslagen bevestigd zijn.</p>}

      {showMap && tournament.status === 'started' && (
        <>
          <MapToggle open={mapOpen} onToggle={onToggleMap} />
          {mapOpen && (
            <ParkOverview
              key={round}
              boards={Math.max(0, ...roundGames.map((g) => g.board_number ?? 0))}
              pairings={pairings}
            />
          )}
        </>
      )}

      <ul className="divide-y divide-zinc-800 border-y border-zinc-800">
        {played.map((game) => (
          <li key={game.id} className="py-2">
            <p className="text-xs text-zinc-500">
              {boardLabel(game.board_number, game.board_owner_id ? name(game.board_owner_id) : null)}
              {game.shift > 1 && <span className="text-amber-300"> · wachtrij, shift {game.shift}</span>}
              {roundGames.some((g) => g.match_index === 2) && ` · partij ${game.match_index}`}
              {game.status === 'disputed' && <span className="text-amber-300"> · conflict: organisator bepaalt uitslag</span>}
              {isMine(game) && <span className="text-violet-300"> · jouw partij</span>}
            </p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="min-w-0 text-sm text-zinc-100">
                <p className="truncate">
                  <span aria-label="Wit">♔</span> {name(game.white_id)}
                </p>
                <p className="truncate">
                  <span aria-label="Zwart">♚</span> {name(game.black_id)}
                </p>
              </div>
              {canManage && game.status === 'disputed' && (
                <p className="mt-1 text-xs text-amber-300">
                  Wit: {game.white_reported ? RESULT_LABELS[game.white_reported] : '–'} · Zwart: {game.black_reported ? RESULT_LABELS[game.black_reported] : '–'}
                </p>
              )}
              {editable ? (
                <select
                  aria-label={`Uitslag ${name(game.white_id)} - ${name(game.black_id)}`}
                  value={game.result ?? ''}
                  disabled={busy}
                  onChange={(event) =>
                    void controller.reportResult(game.id, (event.target.value || null) as PlayedResult | null)
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white"
                >
                  <option value="">Uitslag</option>
                  {(['1-0', '0.5-0.5', '0-1'] as const).map((result) => (
                    <option key={result} value={result}>
                      {RESULT_LABELS[result]}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="shrink-0 text-sm font-semibold text-emerald-300">
                  {game.result ? RESULT_LABELS[game.result] : '–'}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>

      {byes.length > 0 && (
        <p className="text-sm text-zinc-400">Vrij (BYE): {byes.map((g) => name(g.white_id)).join(', ')}</p>
      )}

      {canManage && tournament.status === 'started' && (
        <div>
          <Button type="button" variant="outline" disabled={busy || games.some((g) => g.status === 'disputed')} onClick={finish}>
            Toernooi afronden
          </Button>
          {games.some((g) => g.status === 'disputed') && <p className="mt-1 text-xs text-amber-300">Los eerst alle conflicten op.</p>}
        </div>
      )}
    </div>
  )
}
