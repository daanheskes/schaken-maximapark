import React, { useState } from 'react'
import { Button } from '@ui/button'
import { Badge } from '@ui/badge'
import { ParkTableMap, type PlayerColor } from './ParkTableMap'
import type { MatchScore, TournamentBundle } from '../timeline/types'

interface TournamentPanelProps {
  tournament:
    | (TournamentBundle & {
        created_by?: string | null
        enabled_temp_boards?: number[] | null
      })
    | undefined
  userId: string | null
  isAdmin: boolean
  isRegistered?: boolean
  eventCreatedBy?: string | null
  eventStartsAt?: string | null
  playerNames: Record<string, string>
  onReportScore: (matchId: string, score: MatchScore) => Promise<void>
  onStartOrAdvance: () => Promise<void>
}

const THIRTY_MINUTES_MS = 30 * 60 * 1000

function isWithinStartWindow(startsAt?: string | null): boolean {
  if (!startsAt) return true
  const startsAtMs = Date.parse(startsAt)
  if (Number.isNaN(startsAtMs)) return true
  return Date.now() >= startsAtMs - THIRTY_MINUTES_MS
}

function groupMatchesByRound(matches: TournamentBundle['matches']) {
  const map = new Map<number, TournamentBundle['matches']>()
  for (const match of matches) {
    const list = map.get(match.round) ?? []
    list.push(match)
    map.set(match.round, list)
  }

  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([round, roundMatches]) => [
      round,
      [...roundMatches].sort(
        (a, b) =>
          (a.table_number ?? Number.MAX_SAFE_INTEGER) - (b.table_number ?? Number.MAX_SAFE_INTEGER) ||
          a.id.localeCompare(b.id)
      ),
    ] as const)
}

export function TournamentPanel({
  tournament,
  userId,
  isAdmin,
  isRegistered = false,
  eventCreatedBy,
  eventStartsAt,
  playerNames,
  onReportScore,
  onStartOrAdvance,
}: TournamentPanelProps): React.JSX.Element | null {
  const ownerId = tournament?.created_by ?? eventCreatedBy ?? null
  const isOwnerOrAdmin = Boolean(userId && (isAdmin || (ownerId != null && ownerId === userId)))
  const canStartTournament = isOwnerOrAdmin && isWithinStartWindow(eventStartsAt)

  const [tab, setTab] = useState<'match' | 'swiss' | 'brackets' | 'ranks'>(() =>
    isRegistered ? 'match' : 'swiss'
  )

  if (!tournament) {
    if (!canStartTournament && !isRegistered) {
      return null
    }

    return (
      <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-zinc-400">
            Zodra het toernooi is gestart door de organisatie vind je hier meer informatie.
          </p>
          {canStartTournament && (
            <Button size="sm" onClick={() => void onStartOrAdvance()} className="bg-green-700 hover:bg-green-600">
              Start toernooi
            </Button>
          )}
        </div>
      </div>
    )
  }

  const currentMatches = tournament.matches.filter((m) => m.round === tournament.current_round)
  const myMatch = currentMatches.find((m) => m.white_user_id === userId || m.black_user_id === userId)
  const isWaitingForTable = Boolean(myMatch && myMatch.table_number == null && myMatch.result !== 'bye')
  const opponentId = myMatch?.white_user_id === userId ? myMatch?.black_user_id : myMatch?.white_user_id
  const myReported = myMatch?.white_user_id === userId ? myMatch?.white_reported : myMatch?.black_reported
  const myColor: PlayerColor = myMatch?.white_user_id === userId ? 'white' : 'black'

  const tournamentTempBoards = Array.from(
    new Set(
      [
        ...(tournament.enabled_temp_boards ?? []),
        ...currentMatches.map((m) => m.table_number),
        myMatch?.table_number,
      ].filter((t): t is 8 | 9 => t === 8 || t === 9)
    )
  )

  const boardCapacity = 7 + tournamentTempBoards.length
  const maxPlayersAtBoards = boardCapacity * 2

  const winnersRounds = groupMatchesByRound(tournament.matches.filter((m) => m.bracket === 'winners'))
  const losersRounds = groupMatchesByRound(tournament.matches.filter((m) => m.bracket === 'losers'))

  const sortedStandings = [...tournament.standings].sort(
    (a, b) =>
      (a.final_rank ?? 999) - (b.final_rank ?? 999) ||
      b.swiss_points - a.swiss_points ||
      b.buchholz - a.buchholz
  )

  return (
    <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="border-amber-600/50 text-amber-300">
          Fase:{' '}
          {tournament.phase === 'swiss'
            ? `Swiss ronde ${tournament.current_round}`
            : tournament.phase === 'bracket'
              ? 'Knock-out'
              : 'Afgerond'}
        </Badge>
        {isOwnerOrAdmin && tournament.phase !== 'finished' && (
          <Button size="sm" variant="outline" onClick={() => void onStartOrAdvance()}>
            {tournament.phase === 'swiss' && tournament.current_round < tournament.swiss_rounds
              ? 'Volgende Swiss ronde'
              : tournament.phase === 'swiss'
                ? 'Start winnaars/verliezers KO'
                : 'Sluit & bepaal eindranks'}
          </Button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Toernooi-onderdelen">
        {(['match', 'swiss', 'brackets', 'ranks'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              tab === key ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'
            }`}
          >
            {key === 'match'
              ? 'Mijn tafel'
              : key === 'swiss'
                ? 'Swiss stand'
                : key === 'brackets'
                  ? 'Brackets'
                  : 'Eindstand'}
          </button>
        ))}
      </div>

      {tab === 'match' && (
        <div className="space-y-3">
          {!myMatch ? (
            <p className="text-sm text-zinc-400">Je hebt momenteel geen actieve partij in deze ronde.</p>
          ) : myMatch.result === 'bye' ? (
            <p className="text-sm text-emerald-300">Je hebt deze ronde een bye (1 punt, geen tafel nodig).</p>
          ) : (
            <>
              <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                <p className="text-sm font-semibold text-white">
                  {isWaitingForTable
                    ? `Je staat in de wachtrij voor een tafel (meer dan ${maxPlayersAtBoards} spelers) · tegenstander: ${playerNames[opponentId ?? ''] ?? 'Speler'}`
                    : `Jij speelt nu op tafel ${myMatch.table_number} tegen ${playerNames[opponentId ?? ''] ?? 'Speler'}`}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Status:{' '}
                  {myMatch.status === 'confirmed'
                    ? `Bevestigd (${myMatch.result})`
                    : myMatch.status === 'disputed'
                      ? 'Conflict — wacht op admin'
                      : 'Wacht op beide spelers'}
                </p>
                {myMatch.status !== 'confirmed' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(['1-0', '0.5-0.5', '0-1'] as MatchScore[]).map((score) => (
                      <Button
                        key={score}
                        size="sm"
                        variant={myReported === score ? 'default' : 'outline'}
                        onClick={() => void onReportScore(myMatch.id, score)}
                      >
                        Geef score door: {score}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <ParkTableMap
                activeTable={myMatch.table_number}
                playerColor={myColor}
                enabledTempBoards={tournamentTempBoards}
                canToggleTempBoards={false}
                showCard
              />
            </>
          )}
        </div>
      )}

      {tab === 'swiss' && (
        <div className="space-y-1.5 text-sm">
          {sortedStandings.map((row, index) => (
            <div key={row.user_id} className="flex items-center justify-between rounded bg-zinc-900 px-3 py-1.5">
              <span className="text-zinc-200">
                #{index + 1} {playerNames[row.user_id] ?? 'Speler'}
              </span>
              <span className="text-zinc-400">
                {row.swiss_points} pt · Buchholz {row.buchholz}
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'brackets' && (
        <div className="space-y-4 text-xs">
          {[
            { title: 'Winnaarspoule', rounds: winnersRounds, tone: 'text-emerald-300' },
            { title: 'Verliezerspoule', rounds: losersRounds, tone: 'text-amber-300' },
          ].map(({ title, rounds, tone }) => (
            <div key={title} className="rounded border border-zinc-800 bg-zinc-900/60 p-3">
              <h4 className={`mb-2.5 font-semibold ${tone}`}>{title}</h4>
              {rounds.length === 0 ? (
                <p className="text-zinc-500">Nog geen partijen in deze poule.</p>
              ) : (
                <div className="flex gap-3 overflow-x-auto pb-1">
                  {rounds.map(([round, matches]) => (
                    <div key={round} className="min-w-[14rem] shrink-0 space-y-2">
                      <div className="border-b border-zinc-800 pb-1 font-medium text-zinc-400">
                        Ronde {round}
                      </div>
                      {matches.map((m) => {
                        const isMine = m.white_user_id === userId || m.black_user_id === userId
                        const whiteName = m.white_user_id ? (playerNames[m.white_user_id] ?? 'Speler') : 'Bye'
                        const blackName = m.black_user_id ? (playerNames[m.black_user_id] ?? 'Speler') : 'Bye'
                        const statusLabel =
                          m.result ??
                          (m.status === 'disputed' ? 'Conflict' : m.status === 'confirmed' ? 'Bevestigd' : 'Bezig')

                        return (
                          <div
                            key={m.id}
                            className={`rounded border p-2 ${
                              isMine
                                ? 'border-emerald-500/70 bg-emerald-950/30'
                                : 'border-zinc-800 bg-zinc-950'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                              <span>{m.table_number != null ? `Tafel ${m.table_number}` : 'Wachtrij'}</span>
                              <span>{statusLabel}</span>
                            </div>
                            <div className="truncate font-medium text-zinc-100">{whiteName}</div>
                            <div className="truncate text-zinc-400">vs {blackName}</div>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'ranks' && (
        <div className="space-y-1.5 text-sm">
          {sortedStandings.map((row, index) => (
            <div key={row.user_id} className="flex items-center justify-between rounded bg-zinc-900 px-3 py-1.5">
              <span className="font-medium text-white">
                Rank #{row.final_rank ?? index + 1} · {playerNames[row.user_id] ?? 'Speler'}
              </span>
              <span className="text-zinc-400">
                {row.eliminated_round ? `Uitgeschakeld ronde ${row.eliminated_round}` : 'Actief / Finale'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}