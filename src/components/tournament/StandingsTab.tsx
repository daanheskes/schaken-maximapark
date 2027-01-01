import React, { useState } from 'react'
import { ChevronDown, ChevronUp, Equal } from 'lucide-react'
import { completedStandingsRounds, computeStandings } from '@/lib/tournament/standings'
import { toResultGame, type Game, type TournamentParticipant } from './types'

interface StandingsTabProps {
  title: string
  participants: TournamentParticipant[]
  games: Game[]
  userId: string | null
  swiss: boolean
  currentRound: number
  totalRounds: number
}

const formatPoints = (value: number) => value.toLocaleString('nl-NL', { maximumFractionDigits: 2 })

export function StandingsTab({ title, participants, games, userId, swiss, currentRound, totalRounds }: StandingsTabProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [history, setHistory] = useState(false)
  const [selectedRound, setSelectedRound] = useState<number | 'live' | null>(null)

  const started = games.length > 0
  const completed = completedStandingsRounds(games, currentRound, totalRounds)
  const allPlayed = totalRounds > 0 && completed.length === totalRounds
  const selection = selectedRound === 'live' || (typeof selectedRound === 'number' && completed.includes(selectedRound))
    ? selectedRound
    : allPlayed ? totalRounds : 'live'
  const round = selection === 'live' ? currentRound : selection
  const scheduled = new Set(games.filter((g) => g.round <= round).flatMap((g) => [g.white_id, g.black_id]))
  const players = started
    ? participants.filter((p) => scheduled.has(p.id) || (swiss && selection === 'live' && p.status === 'ready'))
    : participants

  if (players.length === 0) {
    return <p className="text-sm text-zinc-400">Nog geen deelnemers.</p>
  }

  const byId = new Map(players.map((p) => [p.id, p]))
  const names = Object.fromEntries(players.map((p) => [p.id, p.display_name]))
  const rows = computeStandings(
    players.map((p) => p.id),
    names,
    games.map(toResultGame),
    swiss ? 1 : 0,
    started ? round : Infinity
  )
  const query = search.trim().toLowerCase()
  const visible = rows.filter((row) => names[row.playerId].toLowerCase().includes(query))

  const shareText = [
    `♟ ${title} — stand${started ? selection === 'live' ? ' live' : ` na ronde ${round}` : ''}`,
    ...rows.map((row) => `${row.position}. ${names[row.playerId]} – ${formatPoints(row.points)} pt`),
  ].join('\n')

  return (
    <div className="space-y-3">
      {!started && <p className="text-xs text-zinc-500">De punten tellen zodra het toernooi is gestart.</p>}
      {started && (
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          Stand
          <select
            aria-label="Stand kiezen"
            value={selection}
            onChange={(event) => {
              setSelectedRound(event.target.value === 'live' ? 'live' : Number(event.target.value))
            }}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
          >
            <option value="live">Live</option>
            {Array.from({ length: totalRounds }, (_, i) => i + 1).map((number) => (
              <option key={number} value={number} disabled={!completed.includes(number)}>Ronde {number}</option>
            ))}
          </select>
        </label>
      )}
      {players.length > 8 && (
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Speler zoeken..."
          aria-label="Speler zoeken"
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-white"
        />
      )}

      <div className="overflow-x-auto border-y border-zinc-800">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-left text-[11px] uppercase text-zinc-500">
              <th className="py-2 pr-2">Pos</th>
              <th className="px-2 py-2">Speler</th>
              <th className="px-2 py-2 text-right">Pnt</th>
              <th className="px-2 py-2 text-center" title="Winst - remise - verlies">W-R-V</th>
              <th className="py-2 pl-2 text-right" title="Sonneborn-Berger (beslist bij gelijke punten)">SB</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const player = byId.get(row.playerId)!
              const isMe = userId !== null && player.user_id === userId
              const distance = row.trend === null ? 0 : Math.abs(row.trend)
              const trendLabel = row.trend === 0
                ? 'Gelijk gebleven'
                : `${distance} ${distance === 1 ? 'plaats' : 'plaatsen'} ${row.trend !== null && row.trend > 0 ? 'gestegen' : 'gedaald'}`
              return (
                <tr
                  key={row.playerId}
                  className={`border-b border-zinc-800/60 align-top last:border-0 ${isMe ? 'bg-violet-950/40' : ''}`}
                >
                  <td className="whitespace-nowrap py-2 pr-2 text-zinc-300">
                    {started ? row.position : '–'}
                    {started && row.trend !== null && (
                      <span
                        className={`ml-1 inline-flex items-center text-xs ${row.trend > 0 ? 'text-emerald-400' : row.trend < 0 ? 'text-red-400' : 'text-zinc-500'}`}
                        aria-label={trendLabel}
                        title={trendLabel}
                      >
                        {row.trend > 0 ? <ChevronUp size={14} aria-hidden="true" /> : row.trend < 0 ? <ChevronDown size={14} aria-hidden="true" /> : <Equal size={14} aria-hidden="true" />}
                        {row.trend !== 0 && Math.abs(row.trend)}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-zinc-100">
                    {names[row.playerId]}
                    {player.is_guest && <span className="ml-1 text-xs text-zinc-500">gast</span>}
                    {history && (
                      <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-zinc-400">
                        {row.rounds.map(({ round, marks }) => (
                          <span key={round} className="rounded bg-zinc-950 px-1">
                            R{round} {marks.join(' ')}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right font-bold text-white">{formatPoints(row.points)}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-center text-zinc-400">
                    {row.wins}-{row.draws}-{row.losses}
                  </td>
                  <td className="py-2 pl-2 text-right text-zinc-400">{formatPoints(row.sb)}</td>
                </tr>
              )
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="py-3 text-center text-zinc-500">
                  Geen spelers gevonden.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {started && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={history}
            onClick={() => setHistory((current) => !current)}
            className="text-sm text-violet-300"
          >
            {history ? 'Verberg uitslagen per ronde' : 'Toon uitslagen per ronde'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700"
          >
            Deel via WhatsApp
          </a>
        </div>
      )}
    </div>
  )
}
