import React from 'react'
import { MapToggle } from './ParkOverview'
import { ParkTableMap } from './ParkTableMap'
import type { Game, PlayedResult, TournamentParticipant } from './types'
import { RESULT_LABELS } from './types'

interface MatchCardProps {
  me: TournamentParticipant
  round: number
  games: Game[]
  participants: TournamentParticipant[]
  parkId: string
  busy: boolean
  mapOpen: boolean
  onToggleMap: () => void
  onReport: (gameId: string, result: PlayedResult) => void
}

function ColorBadge({ isWhite }: { isWhite: boolean }): React.JSX.Element {
  return isWhite ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-sm font-bold text-zinc-900">
      <span aria-hidden="true">♔</span> Wit
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-zinc-300 bg-black px-3 py-1 text-sm font-bold text-zinc-100">
      <span aria-hidden="true">♚</span> Zwart
    </span>
  )
}

function OwnResult({
  game,
  isWhite,
  busy,
  onReport,
}: {
  game: Game
  isWhite: boolean
  busy: boolean
  onReport: (result: PlayedResult) => void
}): React.JSX.Element {
  if (game.status === 'confirmed' && game.result) {
    return <p className="text-sm text-emerald-300">Uitslag: {RESULT_LABELS[game.result]}</p>
  }
  if (game.status === 'disputed') {
    return <p className="text-sm text-amber-300">Conflict: de uitslagen verschillen. De organisator bepaalt de uitslag.</p>
  }
  const reported = isWhite ? game.white_reported : game.black_reported
  const options: Array<[string, PlayedResult]> = [
    ['Gewonnen', isWhite ? '1-0' : '0-1'],
    ['Remise', '0.5-0.5'],
    ['Verloren', isWhite ? '0-1' : '1-0'],
  ]
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-2">
        {options.map(([label, result]) => (
          <button
            key={label}
            type="button"
            disabled={busy}
            aria-pressed={reported === result}
            onClick={() => onReport(result)}
            className={`min-w-0 rounded-md border px-1 py-2 text-xs font-medium disabled:opacity-60 sm:text-sm ${
              reported === result
                ? 'border-emerald-500 bg-emerald-950/60 text-emerald-200'
                : 'border-zinc-700 text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {reported
        ? <p className="text-xs text-zinc-500">Wacht op bevestiging van je tegenstander.</p>
        : <p className="text-xs text-zinc-500">Beide spelers vullen hun eigen uitslag in.</p>}
    </div>
  )
}

export function MatchCard({
  me,
  round,
  games,
  participants,
  parkId,
  busy,
  mapOpen,
  onToggleMap,
  onReport,
}: MatchCardProps): React.JSX.Element | null {
  const mine = games
    .filter((g) => g.round === round && (g.white_id === me.id || g.black_id === me.id))
    .sort((a, b) => a.match_index - b.match_index)
  if (mine.length === 0) return null

  const first = mine[0]
  if (first.black_id === null) {
    return (
      <section className="border-b border-zinc-800 pb-3 text-center">
        <p className="text-xs uppercase tracking-wide text-zinc-400">Jouw ronde {round}</p>
        <p className="mt-1 text-base font-semibold text-emerald-200">
          Vrije ronde (BYE) — even koffie/thee halen!
        </p>
      </section>
    )
  }

  const byId = (id: string | null) => participants.find((p) => p.id === id)
  const opponent = byId(first.white_id === me.id ? first.black_id : first.white_id)
  const owner = byId(first.board_owner_id)
  const board = first.board_number
  // The map shows the physical boards of the Máximapark only.
  const hasMap = parkId === 'maximapark' && board !== null && board <= 9

  return (
    <section className="border-b border-zinc-800 pb-3" aria-label="Jouw wedstrijd">
      <p className="text-xs uppercase tracking-wide text-violet-300">Jouw wedstrijd · ronde {round}</p>
      <p className="mt-1 text-4xl font-extrabold text-white">
        Bord {board}
        {owner && <span className="text-xl font-semibold text-violet-300"> · eigen bord</span>}
      </p>
      {owner && (
        <p className="text-xs text-zinc-400">
          Bord van {owner.id === me.id ? 'jezelf — zet het klaar!' : owner.display_name}
        </p>
      )}
      {first.shift > 1 && (
        <p className="mt-1 text-sm text-amber-300">
          Wachtrij: shift {first.shift}. Je speelt zodra bord {board} vrij is.
        </p>
      )}
      <p className="mt-2 text-lg text-zinc-100">
        Tegen <span className="font-bold">{opponent?.display_name ?? 'Speler'}</span>
        {opponent?.is_guest && (
          <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-300">Gast</span>
        )}
      </p>

      <div className="mt-3 space-y-3">
        {mine.map((game) => {
          const isWhite = game.white_id === me.id
          return (
            <div key={game.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-zinc-400">
                  {mine.length > 1 ? `Partij ${game.match_index}:` : 'Jij speelt met'}
                </span>
                <ColorBadge isWhite={isWhite} />
              </div>
              <OwnResult game={game} isWhite={isWhite} busy={busy} onReport={(r) => onReport(game.id, r)} />
            </div>
          )
        })}
      </div>

      {hasMap && (
        <>
          <div className="mt-3">
            <MapToggle open={mapOpen} onToggle={onToggleMap} />
          </div>
          {mapOpen && (
            <ParkTableMap
              className="mt-2"
              activeTable={board}
              playerColor={first.white_id === me.id ? 'white' : 'black'}
              enabledTempBoards={[8, 9].filter((n) => n <= board)}
              showCard
            />
          )}
        </>
      )}
    </section>
  )
}
