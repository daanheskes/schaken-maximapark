import React, { useEffect, useRef, useState } from 'react'
import { Badge } from '@ui/badge'
import { Button } from '@ui/button'
import { Card, CardContent, CardHeader } from '@ui/card'
import { DEFAULT_TIME_CONTROL, describeTimeControl, formatDuration } from '@/lib/tournament/estimate'
import { ENGINES, FORMAT_INFO } from '@/lib/tournament/formats'
import {
  formatTimeHM,
  getCountdownLabel,
  getEventEnd,
  getEventStart,
  isRegistrationClosed,
} from '../timeline/timeWindow'
import type { EventItem } from '../timeline/types'
import { FormatPicker } from './FormatPicker'
import { MatchCard } from './MatchCard'
import { ParticipantsTab } from './ParticipantsTab'
import { RoundsTab } from './RoundsTab'
import { StandingsTab } from './StandingsTab'
import type { TournamentParticipant } from './types'
import { useTournament } from './useTournament'

interface TournamentPanelProps {
  event: EventItem
  now: Date
  userId: string | null
  isAdmin: boolean
  onRegister: () => void
}

const THIRTY_MINUTES_MS = 30 * 60 * 1000

const TABS = [
  { key: 'participants', label: 'Deelnemers' },
  { key: 'rounds', label: 'Rondes' },
  { key: 'standings', label: 'Stand' },
] as const

export function TournamentPanel({ event, now, userId, isAdmin, onRegister }: TournamentPanelProps): React.JSX.Element {
  const controller = useTournament({ eventId: event.id, userId, isAdmin, eventCreatedBy: event.createdBy })
  const { loading, loadedFor, available, park, tournament, publicSettings, participants, games, error, busy, create } = controller
  const [chosenTab, setTab] = useState<(typeof TABS)[number]['key'] | null>(null)
  const [mapHiddenRound, setMapHiddenRound] = useState<number | null>(null)
  const [checkinInput, setCheckinInput] = useState('')
  const autoOpenedRef = useRef(false)

  const status = tournament?.status
  const preStart = !tournament || status === 'open' || status === 'draft'
  const live = status === 'started'
  const tab = chosenTab ?? (live ? 'rounds' : status === 'finished' ? 'standings' : 'participants')

  const me = participants.find((p) => p.user_id !== null && p.user_id === userId)
  const isOwnerOrAdmin = Boolean(userId && (isAdmin || event.createdBy === userId))
  const canManage = Boolean(
    userId && (isOwnerOrAdmin || tournament?.created_by === userId || me?.role === 'organizer')
  )

  const registrations = event.participants.filter((p) => p.role === 'player')
  const isRegistered = event.participants.some((p) => p.id === userId)
  const players: TournamentParticipant[] = tournament
    ? participants
    : registrations.map((p) => ({
        id: p.id,
        user_id: p.id,
        display_name: p.name,
        is_guest: false,
        role: 'player',
        status: 'joined',
        brings_pieces: p.hasPieces,
        brings_board: p.bringsBoard,
      }))
  const readyCount = participants.filter((p) => p.status === 'ready').length
  const boards =
    (tournament && !preStart ? tournament.base_boards : park.base_boards) +
    players.filter((p) => p.brings_board).length
  const format = tournament?.format ?? publicSettings?.format ?? 'round_robin'
  const settings = tournament ?? publicSettings
  const time = settings ? {
    minutes: settings.time_minutes,
    incrementSeconds: settings.increment_seconds,
    swissRounds: settings.swiss_rounds,
  } : DEFAULT_TIME_CONTROL
  const startsAt = getEventStart(event)
  const startsInTime = now.getTime() >= startsAt.getTime() - THIRTY_MINUTES_MS
  const isOver = getEventEnd(event).getTime() < now.getTime()

  // Organizers get the check-in, guests and roles right away, without an extra "open" step.
  const shouldOpen = Boolean(userId) && loadedFor === userId && available && !tournament && isOwnerOrAdmin && !isOver
  useEffect(() => {
    if (!shouldOpen || autoOpenedRef.current) return
    autoOpenedRef.current = true
    void create('round_robin')
  }, [shouldOpen, create])

  // The map opens again by itself as soon as a new round starts.
  const currentRound = tournament?.current_round ?? 0
  const mapOpen = mapHiddenRound !== currentRound
  const toggleMap = () => setMapHiddenRound(mapOpen ? currentRound : null)
  const hasOwnMatch =
    live &&
    me?.status === 'ready' &&
    games.some((g) => g.round === currentRound && (g.white_id === me.id || g.black_id === me.id))
  const conflicts = games.filter((game) => game.status === 'disputed').length
  const canJoinNextRound = !tournament || tournament.format !== 'swiss' || tournament.current_round < tournament.total_rounds

  return (
    <Card className="border-zinc-800 bg-zinc-900" aria-label="Toernooi">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <div>
          <h2 className="text-base font-semibold text-white sm:text-xl">
            {startsAt.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' })} -{' '}
            {formatTimeHM(startsAt)}
          </h2>
          <p className="text-zinc-100">{event.title}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-zinc-700 text-zinc-300">{event.tag}</Badge>
          {live && tournament ? (
            <Badge className="gap-1.5 bg-green-950/70 text-green-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-green-400" aria-hidden="true" />
              LIVE · Ronde {tournament.current_round} van {tournament.total_rounds}
            </Badge>
          ) : status === 'finished' ? (
            <Badge variant="outline">Afgerond</Badge>
          ) : now.getTime() < startsAt.getTime() ? (
            <Badge className="bg-green-950/70 text-green-300">{getCountdownLabel(event, now)}</Badge>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        {!available && <p className="text-sm text-zinc-400">De toernooimodule is nog niet geactiveerd.</p>}

        {!isRegistered && status !== 'finished' && (live || !isRegistrationClosed(event, now)) && (
          <Button type="button" onClick={onRegister} className="bg-green-600 text-white hover:bg-green-700">
            {userId ? 'Inschrijven' : 'Log in en schrijf in'}
          </Button>
        )}
        {live && !isRegistered && (
          <p className="text-xs text-zinc-400">
            {canJoinNextRound
              ? 'Na inschrijving kan de organisator je toevoegen aan een volgende ronde.'
              : 'De laatste ronde is begonnen; instromen in dit toernooi is niet meer mogelijk.'}
          </p>
        )}
        {!userId && <p className="text-sm text-zinc-400">Log in om de check-in, live rondes en stand te volgen.</p>}

        {live && me?.status === 'ready' && tournament && (
          <MatchCard
            me={me}
            round={tournament.current_round}
            games={games}
            participants={participants}
            parkId={tournament.park_id}
            busy={busy}
            mapOpen={mapOpen}
            onToggleMap={toggleMap}
            onReport={(gameId, result) => void controller.reportOwnResult(gameId, result)}
          />
        )}
        {live && me?.status === 'joined' && (
          <p className="border-l-2 border-amber-500 pl-2 text-sm text-amber-200">
            {canJoinNextRound
              ? 'Je staat nog niet in het schema. Meld je bij de organisator om in te stromen.'
              : 'De laatste ronde is begonnen; instromen is niet meer mogelijk.'}
          </p>
        )}

        {tournament && preStart && (
          <>
            {canManage && controller.checkinCode && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm text-zinc-400">Check-in code voor spelers</p>
                <p className="font-mono text-2xl font-bold tracking-[0.3em] text-violet-200">{controller.checkinCode}</p>
              </div>
            )}
            {me?.status === 'joined' && (
              <form onSubmit={(event) => {
                event.preventDefault()
                void controller.checkIn(checkinInput)
              }}>
                <label htmlFor={`checkin-${tournament.id}`} className="text-sm text-zinc-200">
                  Ben je in het park? Vul de check-in code in.
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id={`checkin-${tournament.id}`}
                    value={checkinInput}
                    onChange={(event) => setCheckinInput(event.target.value.toUpperCase())}
                    autoComplete="off"
                    maxLength={8}
                    placeholder="CODE"
                    className="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono uppercase text-white"
                  />
                  <Button type="submit" disabled={busy || !checkinInput.trim()} className="bg-green-600 text-white hover:bg-green-700">
                    Ik ben er
                  </Button>
                </div>
              </form>
            )}
            {me?.status === 'ready' && <p className="text-sm text-emerald-300">✓ Je bent aangemeld als aanwezig.</p>}
          </>
        )}

        {!preStart && tournament ? (
          <div>
            <p className="text-sm font-semibold text-white">{describeTimeControl(time)}</p>
            <p className="text-xs text-zinc-500">
              {FORMAT_INFO[tournament.format].label}
              {tournament.estimated_duration_min != null &&
                ` · geschatte duur ± ${formatDuration(tournament.estimated_duration_min)}`}
            </p>
          </div>
        ) : (
          !loading && available && (
            <FormatPicker
              format={format}
              playerCount={players.length}
              readyCount={readyCount}
              boards={boards}
              availableMinutes={event.durationMinutes}
              canEdit={Boolean(tournament) && canManage}
              compact={isRegistered && !canManage}
              busy={busy}
              time={time}
              onChange={(next) => void controller.setFormat(next)}
              onSettingsChange={(next) => void controller.setSettings(next.minutes, next.incrementSeconds, next.swissRounds)}
            />
          )
        )}

        {tournament && preStart && canManage && (
          <div>
            <Button
              type="button"
              disabled={busy || !startsInTime || readyCount < 2 || !ENGINES[tournament.format].implemented}
              onClick={() => {
                const waiting = participants.length - readyCount
                const warning = waiting > 0 ? ` ${waiting} deelnemers zijn niet aanwezig en doen niet mee.` : ''
                if (window.confirm(`Toernooi starten met ${readyCount} spelers?${warning}`)) {
                  void controller.start()
                }
              }}
              className="w-full bg-green-600 text-white hover:bg-green-700 sm:w-auto"
            >
              Start toernooi
            </Button>
            <p className="mt-1 text-xs text-zinc-500">
              {!startsInTime
                ? 'Starten kan vanaf 30 minuten voor aanvang.'
                : readyCount < 2
                  ? 'Zet minimaal 2 spelers op aanwezig.'
                  : `Het schema wordt gemaakt met ${readyCount} aanwezige spelers.`}
            </p>
          </div>
        )}

        {/* Only needed when opening automatically did not work. */}
        {shouldOpen && error && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void create('round_robin')}>
            Toernooi openen
          </Button>
        )}

        {canManage && conflicts > 0 && (
          <button type="button" onClick={() => setTab('rounds')} className="text-left text-sm text-amber-300">
            {conflicts} {conflicts === 1 ? 'uitslagconflict' : 'uitslagconflicten'} · kies de uitslag bij Rondes
          </button>
        )}

        <div className="flex border-b border-zinc-800" role="tablist" aria-label="Toernooi-onderdelen">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`-mb-px flex-auto whitespace-nowrap border-b-2 px-2 py-2 text-sm font-medium ${
                tab === key ? 'border-violet-500 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
              {key === 'participants' && ` (${players.length})`}
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {loading ? (
            <p className="text-sm text-zinc-500">Toernooi laden...</p>
          ) : tab === 'participants' ? (
            <ParticipantsTab controller={controller} participants={players} userId={userId} canManage={canManage} />
          ) : tab === 'rounds' ? (
            <RoundsTab
              controller={controller}
              participants={players}
              format={format}
              boards={boards}
              userId={userId}
              canManage={canManage}
              showMap={park.id === 'maximapark' && !hasOwnMatch}
              mapOpen={mapOpen}
              onToggleMap={toggleMap}
            />
          ) : (
            <StandingsTab title={event.title} participants={players} games={games} userId={userId} swiss={format === 'swiss'} currentRound={currentRound} totalRounds={tournament?.total_rounds ?? 0} />
          )}
        </div>
      </CardContent>
    </Card>
  )
}
