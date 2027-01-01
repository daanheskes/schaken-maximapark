import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getSafeDisplayName } from '@/lib/utils'
import { assignBoards } from '@/lib/tournament/boards'
import { estimateDurationMinutes } from '@/lib/tournament/estimate'
import { ENGINES } from '@/lib/tournament/formats'
import type { TournamentFormat } from '@/lib/tournament/types'
import { toResultGame, type Game, type Park, type PlayedResult, type Tournament, type TournamentParticipant } from './types'

const DEFAULT_PARK: Park = { id: 'maximapark', name: 'Máximapark', base_boards: 7 }

interface TournamentState {
  loading: boolean
  /** User for whom the data was loaded; null until a logged-in load has finished. */
  loadedFor: string | null
  /** False when the database does not (yet) have the tournament tables. */
  available: boolean
  park: Park
  tournament: Tournament | null
  publicSettings: Pick<Tournament, 'format' | 'time_minutes' | 'increment_seconds' | 'swiss_rounds'> | null
  participants: TournamentParticipant[]
  games: Game[]
  checkinCode: string | null
}

const INITIAL_STATE: TournamentState = {
  loading: true,
  loadedFor: null,
  available: true,
  park: DEFAULT_PARK,
  tournament: null,
  publicSettings: null,
  participants: [],
  games: [],
  checkinCode: null,
}

interface UseTournamentParams {
  eventId: string
  userId: string | null
  isAdmin: boolean
  eventCreatedBy: string | null
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

const extraBoardOwners = (participants: TournamentParticipant[]) =>
  participants.filter((p) => p.brings_board).map((p) => p.id)

function isPublicSettings(value: unknown): value is NonNullable<TournamentState['publicSettings']> {
  if (typeof value !== 'object' || value === null) return false
  return 'format' in value && (value.format === 'round_robin' || value.format === 'double_round_robin' || value.format === 'swiss') &&
    'time_minutes' in value && typeof value.time_minutes === 'number' &&
    'increment_seconds' in value && typeof value.increment_seconds === 'number' &&
    'swiss_rounds' in value && typeof value.swiss_rounds === 'number'
}

export function useTournament({ eventId, userId, isAdmin, eventCreatedBy }: UseTournamentParams) {
  const [state, setState] = useState<TournamentState>(INITIAL_STATE)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const requestId = ++requestRef.current
    if (!supabase) {
      setState({ ...INITIAL_STATE, loading: false })
      return
    }

    if (!userId) {
      const { data, error: settingsError } = await supabase.rpc('get_tournament_public_settings', { p_event_id: eventId }).maybeSingle()
      if (requestId !== requestRef.current) return
      if (settingsError || (data !== null && !isPublicSettings(data))) {
        setError('De toernooi-instellingen konden niet worden geladen.')
        setState({ ...INITIAL_STATE, loading: false, available: false })
        return
      }
      setState({ ...INITIAL_STATE, loading: false, publicSettings: data })
      return
    }

    const [eventResult, tournamentResult] = await Promise.all([
      supabase.from('events').select('parks(id,name,base_boards)').eq('id', eventId).maybeSingle(),
      supabase.from('tournaments').select('*').eq('event_id', eventId).maybeSingle(),
    ])
    if (requestId !== requestRef.current) return
    if (tournamentResult.error) {
      setState({ ...INITIAL_STATE, loading: false, available: false })
      return
    }

    const park = (eventResult.data?.parks as unknown as Park | null) ?? DEFAULT_PARK
    const tournament = tournamentResult.data as Tournament | null
    if (!tournament) {
      setState({ ...INITIAL_STATE, loading: false, loadedFor: userId, park })
      return
    }

    const [participantResult, gameResult] = await Promise.all([
      supabase
        .from('tournament_participants')
        .select('*')
        .eq('tournament_id', tournament.id)
        .order('created_at'),
      supabase
        .from('games')
        .select('*')
        .eq('tournament_id', tournament.id)
        .order('round')
        .order('shift')
        .order('board_number')
        .order('match_index'),
    ])
    if (requestId !== requestRef.current) return
    if (participantResult.error || gameResult.error) {
      setError('Het toernooi kon niet worden geladen.')
      setState((current) => ({ ...current, loading: false }))
      return
    }

    const participants = ((participantResult.data ?? []) as TournamentParticipant[]).map((p) => ({
      ...p,
      display_name: getSafeDisplayName(p.display_name),
    }))
    const organizes =
      isAdmin ||
      tournament.created_by === userId ||
      eventCreatedBy === userId ||
      participants.some((p) => p.user_id === userId && p.role === 'organizer')

    let checkinCode: string | null = null
    if (organizes && (tournament.status === 'open' || tournament.status === 'draft')) {
      const { data } = await supabase.rpc('get_checkin_code', { p_tournament_id: tournament.id })
      checkinCode = (data as string | null) ?? null
      if (requestId !== requestRef.current) return
    }

    setState({
      loading: false,
      loadedFor: userId,
      available: true,
      park,
      tournament,
      publicSettings: tournament,
      participants,
      games: (gameResult.data ?? []) as Game[],
      checkinCode,
    })
  }, [eventId, userId, isAdmin, eventCreatedBy])

  useEffect(() => {
    void load()
  }, [load])

  const tournamentId = state.tournament?.id

  useEffect(() => {
    if (!supabase || !userId) return
    const client = supabase
    let timer: number | undefined
    // A new schedule changes many rows at once; reload only once.
    const reload = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void load(), 250)
    }
    const channel = client
      .channel(`tournament-${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter: `event_id=eq.${eventId}` }, reload)
    if (tournamentId) {
      const filter = `tournament_id=eq.${tournamentId}`
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_participants', filter }, reload)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter }, reload)
    }
    channel.subscribe()

    return () => {
      window.clearTimeout(timer)
      void client.removeChannel(channel)
    }
  }, [eventId, userId, tournamentId, load])

  const call = useCallback(async (name: string, args: Record<string, unknown>): Promise<boolean> => {
    if (!supabase) return false
    setBusy(true)
    setError(null)
    const { error: rpcError } = await supabase.rpc(name, args)
    if (rpcError) setError(rpcError.message)
    await load()
    setBusy(false)
    return !rpcError
  }, [load])

  const create = useCallback(
    (format: TournamentFormat) => call('create_tournament', { p_event_id: eventId, p_format: format }),
    [call, eventId]
  )

  const { tournament, participants, games, park } = state
  const id = tournament?.id

  const start = async (): Promise<boolean> => {
    if (!tournament) return false
    const ready = participants.filter((p) => p.status === 'ready')
    const owners = extraBoardOwners(ready)
    const schedule = tournament.format === 'swiss' ? [] : ENGINES[tournament.format].createSchedule(shuffle(ready.map((p) => p.id)))
    return call('start_tournament', {
      p_tournament_id: id,
      p_format: tournament.format,
      p_games: assignBoards(schedule, { baseBoards: park.base_boards, extraBoardOwnerIds: owners }),
      p_estimated_minutes: estimateDurationMinutes(tournament.format, ready.length, park.base_boards + owners.length, {
        minutes: tournament.time_minutes,
        incrementSeconds: tournament.increment_seconds,
        swissRounds: tournament.swiss_rounds,
      }),
    })
  }

  /** Adds an account player (participantId) or a new guest (guestName) to the rounds that are not played yet. */
  const admitLate = async (participantId: string | null, guestName: string | null): Promise<boolean> => {
    if (!tournament) return false
    const newId = participantId ?? crypto.randomUUID()
    const playing = participants.filter((p) => p.status === 'ready' || p.id === newId)
    const ids = [...playing.filter((p) => p.id !== newId).map((p) => p.id), newId]
    const locked = games.filter((g) => g.round <= tournament.current_round).map(toResultGame)
    const schedule = tournament.format === 'swiss' ? [] : ENGINES[tournament.format].rescheduleAfter(ids, locked, tournament.current_round)
    return call('admit_late', {
      p_tournament_id: id,
      p_participant_id: newId,
      p_guest_name: guestName,
      p_games: assignBoards(schedule, {
        baseBoards: tournament.base_boards,
        extraBoardOwnerIds: extraBoardOwners(playing),
      }),
      p_expected_round: tournament.current_round,
    })
  }

  return {
    ...state,
    error,
    busy,
    create,
    setFormat: (format: TournamentFormat) => call('set_tournament_format', { p_tournament_id: id, p_format: format }),
    setSettings: (minutes: number, incrementSeconds: number, swissRounds: number) =>
      call('set_tournament_settings', {
        p_tournament_id: id, p_minutes: minutes, p_increment_seconds: incrementSeconds, p_swiss_rounds: swissRounds,
      }),
    checkIn: (code: string) => call('check_in', { p_tournament_id: id, p_code: code.trim().toUpperCase() }),
    setStatus: (participantId: string, status: TournamentParticipant['status']) =>
      call('set_participant_status', { p_participant_id: participantId, p_status: status }),
    addGuest: (name: string) => call('add_guest', { p_tournament_id: id, p_name: name }),
    removeGuest: (participantId: string) => call('remove_participant', { p_participant_id: participantId }),
    setRole: (participantId: string, role: TournamentParticipant['role']) =>
      call('set_participant_role', { p_participant_id: participantId, p_role: role }),
    reportResult: (gameId: string, result: PlayedResult | null) =>
      call('report_game_result', { p_game_id: gameId, p_result: result }),
    reportOwnResult: (gameId: string, result: PlayedResult) =>
      call('report_player_game_result', { p_game_id: gameId, p_result: result }),
    finish: () => call('finish_tournament', { p_tournament_id: id }),
    start,
    admitLate,
  }
}

export type TournamentController = ReturnType<typeof useTournament>
