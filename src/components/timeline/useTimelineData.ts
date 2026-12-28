import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getSafeDisplayName } from '@/lib/utils'
import {
  CHAT_COOLDOWN_MS,
  DEFAULT_DURATION_MINUTES,
  EVENTS_LOOKBACK_MS,
  MAX_TOURNAMENT_TABLES,
} from './time'
import {
  isRegistrationClosed,
  normalizeRating,
  normalizeTag,
  normalizeVisibility,
} from './timeWindow'
import type {
  ChatMessage,
  CreateEventInput,
  EventItem,
  MatchScore,
  Participant,
  PlayerRating,
  TournamentBundle,
  TournamentMatch,
  TournamentStanding,
  WeatherSummary,
} from './types'

interface UseTimelineDataParams {
  isAuthenticated: boolean
  userId: string | null
  profile: { nickname: string; rating: PlayerRating } | null
  isAdmin: boolean
  selectedEventId: string | null
  onRequireAuth: (eventId: string) => void
  onOpenAccount: () => void
}

interface TimelineSnapshotParticipantRow {
  event_id: string
  user_id: string
  brings_coffee_cart: boolean
  has_pieces: boolean
  has_clock: boolean
  attended: boolean
  is_barista: boolean
  nickname: string | null
  rating: PlayerRating | null
}

interface TimelineSnapshotEventRow {
  id: string
  title: string | null
  starts_at: string
  duration_minutes: number | null
  tag: string | null
  visibility: string | null
  created_by: string | null
  published_by_admin: boolean | null
  is_archived: boolean | null
  deleted_at?: string | null
  manual_player_count: number | null
}

interface TimelineSnapshotRpc {
  events?: TimelineSnapshotEventRow[]
  participants?: TimelineSnapshotParticipantRow[]
}

export function useTimelineData({
  isAuthenticated,
  userId,
  profile,
  isAdmin,
  selectedEventId,
  onRequireAuth,
  onOpenAccount,
}: UseTimelineDataParams) {
  const [events, setEvents] = useState<EventItem[]>([])
  const [weatherByEvent, setWeatherByEvent] = useState<Record<string, WeatherSummary | null>>({})
  const [tournamentsByEvent, setTournamentsByEvent] = useState<Record<string, TournamentBundle>>({})
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [eventsInitialized, setEventsInitialized] = useState(false)
  const [adminBusyUserId, setAdminBusyUserId] = useState<string | null>(null)
  const [eventManualCounts, setEventManualCounts] = useState<Record<string, string>>({})
  const [eventManualCountBusy, setEventManualCountBusy] = useState<string | null>(null)
  const [creatingEvent, setCreatingEvent] = useState(false)
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatNames, setChatNames] = useState<Record<string, string>>({})
  const [chatRatings, setChatRatings] = useState<Record<string, PlayerRating>>({})
  const [chatSelectedMessage, setChatSelectedMessage] = useState<Record<string, string>>({})
  const [chatSendingEventId, setChatSendingEventId] = useState<string | null>(null)
  const [chatCooldownUntil, setChatCooldownUntil] = useState<Record<string, number>>({})

  const initializeRequestRef = useRef(0)
  const pendingPiecesRef = useRef(new Map<string, boolean>())
  const pendingClocksRef = useRef(new Map<string, boolean>())
  const pendingCoffeeCartRef = useRef(new Map<string, boolean>())

  const initializeEvents = useCallback(async (): Promise<void> => {
    const requestId = ++initializeRequestRef.current

    if (!supabase) {
      setEvents([])
      setEventsInitialized(true)
      setLoadError('Supabase is niet geconfigureerd.')
      return
    }

    const lookbackCutoff = new Date(Date.now() - EVENTS_LOOKBACK_MS).toISOString()

    const { data: snapshotData, error: snapshotError } = await supabase.rpc('get_timeline_snapshot', {
      p_selected_event_id: selectedEventId,
      p_lookback_cutoff: lookbackCutoff,
    })
    if (requestId !== initializeRequestRef.current) return

    if (snapshotError) {
      setEvents([])
      setEventsInitialized(true)
      setLoadError('Speelmomenten konden niet worden geladen uit Supabase.')
      return
    }

    const snapshot = (snapshotData ?? {}) as TimelineSnapshotRpc
    const eventRows = Array.isArray(snapshot.events) ? snapshot.events : []
    const participantRows = Array.isArray(snapshot.participants) ? snapshot.participants : []

    const loadedEvents: EventItem[] = eventRows.map((row) => ({
      id: row.id,
      title: row.title ?? 'Speelmoment Máximapark',
      startsAt: new Date(row.starts_at),
      durationMinutes: Number(row.duration_minutes) || DEFAULT_DURATION_MINUTES,
      tag: normalizeTag(row.tag),
      visibility: normalizeVisibility(row.visibility),
      createdBy: row.created_by ?? null,
      publishedByAdmin: Boolean(row.published_by_admin),
      isArchived: Boolean(row.is_archived || row.deleted_at),
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
      participants: [],
      manualPlayerCount: row.manual_player_count ?? null,
    }))

    if (loadedEvents.length === 0) {
      setEvents([])
      setChatMessages([])
      setTournamentsByEvent({})
      setEventsInitialized(true)
      setLoadError(null)
      return
    }

    const eventIds = loadedEvents.map((event) => event.id)
    const nameMap = new Map<string, string>()

    const emailByUser = new Map<string, string>()
    if (isAdmin) {
      const { data: eventParticipantRows } = await supabase.rpc('admin_list_event_participants', {
        p_event_ids: eventIds,
      })
      for (const row of (eventParticipantRows ?? []) as Array<{
        participant_id: string
        participant_email: string | null
      }>) {
        emailByUser.set(row.participant_id, row.participant_email ?? '')
      }
    }

    participantRows.forEach((r) => {
      nameMap.set(r.user_id, getSafeDisplayName(r.nickname))
    })

    loadedEvents.forEach((event) => {
      event.participants = participantRows
        .filter((r) => r.event_id === event.id)
        .map((r) => {
          const isBaristaEligible = Boolean(r.is_barista)
          const bringsCoffeeCart = isBaristaEligible && Boolean(r.brings_coffee_cart)
          return {
            id: r.user_id,
            name: getSafeDisplayName(r.nickname),
            email: emailByUser.get(r.user_id),
            isRegistered: true,
            isBaristaEligible,
            bringsCoffeeCart,
            role: bringsCoffeeCart ? 'barista' : 'player',
            rating: r.rating ?? undefined,
            hasPieces: Boolean(r.has_pieces),
            hasClock: Boolean(r.has_clock),
            attended: Boolean(r.attended),
          }
        })
    })

    const { data: messages } = await supabase
      .from('event_chat_messages')
      .select('id,event_id,user_id,message,kind,created_at')
      .in('event_id', eventIds)
      .order('created_at', { ascending: true })

    const loadedMessages = (messages ?? []) as ChatMessage[]
    setChatMessages(loadedMessages)

    const chatUserIds = [
      ...new Set(loadedMessages.map((m) => m.user_id).filter((id): id is string => Boolean(id))),
    ]
    if (chatUserIds.length > 0) {
      const { data: chatProfiles } = await supabase.from('profiles').select('id,nickname,rating').in('id', chatUserIds)
      setChatNames(Object.fromEntries((chatProfiles ?? []).map((item) => [item.id, getSafeDisplayName(item.nickname)])))
      setChatRatings(Object.fromEntries((chatProfiles ?? []).map((item) => [item.id, normalizeRating(item.rating)])))
      chatProfiles?.forEach((p) => nameMap.set(p.id, getSafeDisplayName(p.nickname)))
    }

    const { data: tournamentRows } = await supabase
      .from('tournaments')
      .select('id,event_id,phase,current_round,swiss_rounds')
      .in('event_id', eventIds)

    const bundleMap: Record<string, TournamentBundle> = {}
    if (tournamentRows && tournamentRows.length > 0) {
      const tournamentIds = tournamentRows.map((t) => t.id)
      const [{ data: matchRows }, { data: standingRows }] = await Promise.all([
        supabase.from('tournament_matches').select('*').in('tournament_id', tournamentIds),
        supabase.from('tournament_standings').select('*').in('tournament_id', tournamentIds),
      ])

      const extraUserIds = new Set<string>()
      ;(matchRows ?? []).forEach((m: TournamentMatch) => {
        if (m.white_user_id) extraUserIds.add(m.white_user_id)
        if (m.black_user_id) extraUserIds.add(m.black_user_id)
      })
      ;(standingRows ?? []).forEach((s: TournamentStanding) => extraUserIds.add(s.user_id))

      const missingIds = [...extraUserIds].filter((id) => !nameMap.has(id))
      if (missingIds.length > 0) {
        const { data: extraProfiles } = await supabase.from('profiles').select('id,nickname').in('id', missingIds)
        extraProfiles?.forEach((p) => nameMap.set(p.id, getSafeDisplayName(p.nickname)))
      }

      for (const t of tournamentRows) {
        bundleMap[t.event_id] = {
          id: t.id,
          event_id: t.event_id,
          phase: t.phase,
          current_round: t.current_round,
          swiss_rounds: t.swiss_rounds,
          matches: ((matchRows ?? []) as TournamentMatch[]).filter((m) => m.tournament_id === t.id),
          standings: ((standingRows ?? []) as TournamentStanding[]).filter((s) => s.tournament_id === t.id),
        }
      }
    }

    if (requestId !== initializeRequestRef.current) return

    loadedEvents.forEach((event) => {
      event.participants.forEach((participant) => {
        const key = `${event.id}:${participant.id}`

        const pendingPieces = pendingPiecesRef.current.get(key)
        if (pendingPieces !== undefined) {
          if (participant.hasPieces === pendingPieces) pendingPiecesRef.current.delete(key)
          else participant.hasPieces = pendingPieces
        }

        const pendingClock = pendingClocksRef.current.get(key)
        if (pendingClock !== undefined) {
          if (participant.hasClock === pendingClock) pendingClocksRef.current.delete(key)
          else participant.hasClock = pendingClock
        }

        const pendingCoffeeCart = pendingCoffeeCartRef.current.get(key)
        if (pendingCoffeeCart !== undefined) {
          if (participant.bringsCoffeeCart === pendingCoffeeCart) pendingCoffeeCartRef.current.delete(key)
          else {
            participant.bringsCoffeeCart = pendingCoffeeCart
            participant.role = participant.isBaristaEligible && pendingCoffeeCart ? 'barista' : 'player'
          }
        }
      })
    })

    setPlayerNames(Object.fromEntries(nameMap))
    setTournamentsByEvent(bundleMap)
    setEvents(loadedEvents)
    setEventsInitialized(true)
    setLoadError(null)
    setEventManualCounts(
      Object.fromEntries(
        loadedEvents.map((event) => [event.id, event.manualPlayerCount == null ? '' : String(event.manualPlayerCount)])
      )
    )
  }, [isAdmin, selectedEventId])

  useEffect(() => {
    void initializeEvents()
  }, [initializeEvents, profile?.nickname, profile?.rating])

  useEffect(() => {
    if (!supabase) return
    const client = supabase

    const channel = client
      .channel('timeline-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_chat_messages' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_settings' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches' }, () => void initializeEvents())
      .subscribe()

    return () => {
      void client.removeChannel(channel)
    }
  }, [initializeEvents])

  const createEvent = async (input: CreateEventInput): Promise<boolean> => {
    if (!isAuthenticated || !userId) {
      onRequireAuth('new-event')
      return false
    }
    if (!supabase) return false

    const startsAt = new Date(`${input.date}T${input.startTime}:00`)
    if (Number.isNaN(startsAt.getTime())) {
      setLoadError('Ongeldige datum of starttijd.')
      return false
    }

    const durationMinutes = Math.max(30, Math.round(input.durationHours * 60))
    const slugDate = `${input.date.replace(/-/g, '')}-${input.startTime.replace(':', '')}`
    const id = `custom-${slugDate}-${crypto.randomUUID().slice(0, 6)}`

    setCreatingEvent(true)
    const { error } = await supabase.from('events').insert({
      id,
      title: input.title.trim(),
      starts_at: startsAt.toISOString(),
      duration_minutes: durationMinutes,
      tag: input.tag,
      visibility: input.visibility,
      created_by: userId,
      published_by_admin: isAdmin && input.visibility === 'public',
      is_archived: false,
    })
    setCreatingEvent(false)

    if (error) {
      setLoadError(`Evenement aanmaken mislukt: ${error.message}`)
      return false
    }

    await supabase
      .from('registrations')
      .upsert(
        { event_id: id, user_id: userId, brings_coffee_cart: false, has_pieces: false, has_clock: false },
        { onConflict: 'event_id,user_id' }
      )

    await initializeEvents()
    return true
  }

  const deleteEvent = async (event: EventItem): Promise<boolean> => {
    if (!supabase || !isAuthenticated || !userId) return false
    const canDelete = isAdmin || event.createdBy === userId
    if (!canDelete) {
      setLoadError('Alleen de eigenaar of een beheerder kan dit speelmoment verwijderen.')
      return false
    }

    setDeletingEventId(event.id)
    setLoadError(null)
    const deletedAtIso = new Date().toISOString()

    const { error } = await supabase.rpc('soft_delete_event', { p_event_id: event.id })
    setDeletingEventId(null)

    if (error) {
      setLoadError(`Verwijderen mislukt: ${error.message}`)
      return false
    }

    setEvents((current) =>
      current.map((item) =>
        item.id === event.id
          ? { ...item, isArchived: true, deletedAt: new Date(deletedAtIso) }
          : item
      )
    )
    await initializeEvents()
    return true
  }

  const restoreEvent = async (event: EventItem): Promise<boolean> => {
    if (!supabase || !isAuthenticated || !userId) return false
    const canRestore = isAdmin || event.createdBy === userId
    if (!canRestore) {
      setLoadError('Alleen de eigenaar of een beheerder kan dit speelmoment herstellen.')
      return false
    }

    setDeletingEventId(event.id)
    setLoadError(null)

    const { error } = await supabase.rpc('restore_event', { p_event_id: event.id })
    setDeletingEventId(null)

    if (error) {
      setLoadError(`Herstellen mislukt: ${error.message}`)
      return false
    }

    setEvents((current) =>
      current.map((item) =>
        item.id === event.id ? { ...item, isArchived: false, deletedAt: null } : item
      )
    )
    await initializeEvents()
    return true
  }

  const toggleRegistration = async (eventId: string): Promise<void> => {
    if (!isAuthenticated || !userId) {
      onRequireAuth(eventId)
      return
    }
    if (!profile) {
      onOpenAccount()
      return
    }
    if (!supabase) return

    const event = events.find((item) => item.id === eventId)
    if (event && isRegistrationClosed(event, new Date()) && !event.participants.some((p) => p.id === userId)) {
      setLoadError('Inschrijven is niet meer mogelijk vanaf het starttijdstip van het speelmoment.')
      return
    }

    const isRegistered = event?.participants.some((p) => p.id === userId)
    if (isRegistered) {
      const { error } = await supabase.from('registrations').delete().eq('event_id', eventId).eq('user_id', userId)
      if (error) {
        setLoadError('Uitschrijven is mislukt.')
        return
      }
      await initializeEvents()
      return
    }

    const { error } = await supabase
      .from('registrations')
      .upsert(
        { event_id: eventId, user_id: userId, brings_coffee_cart: false, has_pieces: false, has_clock: false },
        { onConflict: 'event_id,user_id' }
      )
    if (error) {
      setLoadError('Inschrijven is mislukt.')
      return
    }
    await initializeEvents()
  }

  const updateCoffeeCartForRegistration = async (eventId: string, bringsCoffeeCart: boolean): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return
    const participant = events.find((e) => e.id === eventId)?.participants.find((p) => p.id === userId)
    if (!participant?.isBaristaEligible) return

    const key = `${eventId}:${userId}`
    const prevCart = participant.bringsCoffeeCart
    const prevRole = participant.role

    pendingCoffeeCartRef.current.set(key, bringsCoffeeCart)
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? {
              ...event,
              participants: event.participants.map((p) =>
                p.id === userId
                  ? { ...p, bringsCoffeeCart, role: bringsCoffeeCart ? 'barista' : 'player' }
                  : p
              ),
            }
          : event
      )
    )

    const { error } = await supabase
      .from('registrations')
      .update({ brings_coffee_cart: bringsCoffeeCart })
      .eq('event_id', eventId)
      .eq('user_id', userId)

    if (error) {
      pendingCoffeeCartRef.current.delete(key)
      setEvents((current) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                participants: event.participants.map((p) =>
                  p.id === userId ? { ...p, bringsCoffeeCart: prevCart, role: prevRole } : p
                ),
              }
            : event
        )
      )
      setLoadError('Het aanpassen van de koffiekar-optie is mislukt.')
      return
    }
    await initializeEvents()
  }

  const updatePiecesForRegistration = async (eventId: string, hasPieces: boolean): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return
    const key = `${eventId}:${userId}`
    pendingPiecesRef.current.set(key, hasPieces)
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? { ...event, participants: event.participants.map((p) => (p.id === userId ? { ...p, hasPieces } : p)) }
          : event
      )
    )
    const { error } = await supabase
      .from('registrations')
      .update({ has_pieces: hasPieces })
      .eq('event_id', eventId)
      .eq('user_id', userId)
    if (error) {
      pendingPiecesRef.current.delete(key)
      setLoadError('Het aangeven van schaakstukken is mislukt.')
      return
    }
    await initializeEvents()
  }

  const updateClockForRegistration = async (eventId: string, hasClock: boolean): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return
    const key = `${eventId}:${userId}`
    pendingClocksRef.current.set(key, hasClock)
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? { ...event, participants: event.participants.map((p) => (p.id === userId ? { ...p, hasClock } : p)) }
          : event
      )
    )
    const { error } = await supabase
      .from('registrations')
      .update({ has_clock: hasClock })
      .eq('event_id', eventId)
      .eq('user_id', userId)
    if (error) {
      pendingClocksRef.current.delete(key)
      setLoadError('Het aangeven van een schaakklok is mislukt.')
      return
    }
    await initializeEvents()
  }

  const setAttended = async (eventId: string, targetUserId: string, attended: boolean): Promise<void> => {
    if (!supabase) return
    setAdminBusyUserId(targetUserId)
    const { error } = await supabase
      .from('registrations')
      .update({ attended })
      .eq('event_id', eventId)
      .eq('user_id', targetUserId)
    setAdminBusyUserId(null)
    if (error) setLoadError(`Aanwezigheid bevestigen mislukt: ${error.message}`)
    else await initializeEvents()
  }

  const saveManualPlayerCount = async (eventId: string): Promise<void> => {
    if (!supabase) return
    const rawValue = eventManualCounts[eventId]?.trim() ?? ''
    const parsedValue = rawValue === '' ? null : Number(rawValue)
    if (parsedValue !== null && (!Number.isInteger(parsedValue) || parsedValue < 0)) {
      setLoadError('Het handmatige spelersaantal moet een geheel getal of leeg zijn.')
      return
    }
    setEventManualCountBusy(eventId)
    const { error } = await supabase
      .from('event_settings')
      .upsert({ event_id: eventId, manual_player_count: parsedValue }, { onConflict: 'event_id' })
    setEventManualCountBusy(null)
    if (error) setLoadError(`Handmatig spelersaantal opslaan mislukt: ${error.message}`)
    else await initializeEvents()
  }

  const kickParticipant = async (eventId: string, participant: Participant): Promise<void> => {
    if (!supabase || !window.confirm(`${participant.name} verwijderen uit dit speelmoment?`)) return
    setAdminBusyUserId(participant.id)
    const { error } = await supabase.from('registrations').delete().eq('event_id', eventId).eq('user_id', participant.id)
    setAdminBusyUserId(null)
    if (error) setLoadError(`Speler verwijderen mislukt: ${error.message}`)
    else await initializeEvents()
  }

  const banParticipant = async (participant: Participant): Promise<void> => {
    if (!supabase || !window.confirm(`${participant.name} permanent verbannen?`)) return
    setAdminBusyUserId(participant.id)
    const reason = window.prompt('Reden voor de ban (optioneel):')
    if (reason === null) {
      setAdminBusyUserId(null)
      return
    }
    const { error } = await supabase.functions.invoke('admin-actions', {
      body: { action: 'ban', targetUserId: participant.id, reason },
    })
    setAdminBusyUserId(null)
    if (error) setLoadError(`Speler verbannen mislukt: ${error.message}`)
    else await initializeEvents()
  }

  const sendChatMessage = async (eventId: string): Promise<void> => {
    const message = chatSelectedMessage[eventId]
    if (!supabase || !isAuthenticated || !message) return
    setChatSendingEventId(eventId)
    const { error } = await supabase.rpc('post_event_chat_message', { p_event_id: eventId, p_message: message })
    setChatSendingEventId(null)
    if (error) {
      setLoadError(`Bericht plaatsen mislukt: ${error.message}`)
      return
    }
    setChatCooldownUntil((current) => ({ ...current, [eventId]: Date.now() + CHAT_COOLDOWN_MS }))
    setChatSelectedMessage((current) => ({ ...current, [eventId]: '' }))
    await initializeEvents()
  }

  const reportMatchScore = async (matchId: string, score: MatchScore): Promise<void> => {
    if (!supabase || !isAuthenticated) return
    const { error } = await supabase.rpc('report_tournament_match_result', {
      p_match_id: matchId,
      p_score: score,
    })
    if (error) {
      setLoadError(`Score doorgeven mislukt: ${error.message}`)
      return
    }
    await initializeEvents()
  }

  const createOrAdvanceTournament = async (eventId: string): Promise<void> => {
    if (!supabase || !isAdmin) return
    const client = supabase
    const event = events.find((e) => e.id === eventId)
    if (!event) return

    const players = event.participants.filter((p) => p.role === 'player')
    if (players.length < 2) {
      setLoadError('Er zijn minimaal 2 actieve spelers nodig om een toernooi te starten.')
      return
    }

    const existing = tournamentsByEvent[eventId]
    if (!existing) {
      const { data: tournament, error } = await client
        .from('tournaments')
        .insert({ event_id: eventId, phase: 'swiss', current_round: 1, swiss_rounds: 3 })
        .select('id')
        .single()
      if (error || !tournament) {
        setLoadError(`Toernooi starten mislukt: ${error?.message ?? ''}`)
        return
      }

      await client.from('tournament_standings').insert(
        players.map((p) => ({
          tournament_id: tournament.id,
          user_id: p.id,
          swiss_points: 0,
          buchholz: 0,
          wins: 0,
          draws: 0,
          losses: 0,
        }))
      )

      const shuffled = [...players].sort(() => Math.random() - 0.5)
      const matchesPayload: Array<Record<string, unknown>> = []
      let table = 1
      for (let i = 0; i < shuffled.length; i += 2) {
        const white = shuffled[i]
        const black = shuffled[i + 1] ?? null
        matchesPayload.push({
          tournament_id: tournament.id,
          round: 1,
          bracket: 'swiss',
          table_number: black ? (table <= MAX_TOURNAMENT_TABLES ? table++ : null) : null,
          white_user_id: white.id,
          black_user_id: black?.id ?? null,
          result: black ? null : 'bye',
          status: black ? 'pending' : 'confirmed',
        })
      }
      await client.from('tournament_matches').insert(matchesPayload)
      await initializeEvents()
      return
    }

    const sortedStandings = [...existing.standings].sort(
      (a, b) => b.swiss_points - a.swiss_points || b.buchholz - a.buchholz
    )
    const nextRound = existing.current_round + 1

    if (existing.phase === 'swiss' && existing.current_round < existing.swiss_rounds) {
      const matchesPayload: Array<Record<string, unknown>> = []
      let table = 1
      for (let i = 0; i < sortedStandings.length; i += 2) {
        const white = sortedStandings[i]
        const black = sortedStandings[i + 1] ?? null
        matchesPayload.push({
          tournament_id: existing.id,
          round: nextRound,
          bracket: 'swiss',
          table_number: black ? (table <= MAX_TOURNAMENT_TABLES ? table++ : null) : null,
          white_user_id: white.user_id,
          black_user_id: black?.user_id ?? null,
          result: black ? null : 'bye',
          status: black ? 'pending' : 'confirmed',
        })
      }
      await client.from('tournament_matches').insert(matchesPayload)
      await client.from('tournaments').update({ current_round: nextRound }).eq('id', existing.id)
    } else if (existing.phase === 'swiss') {
      const half = Math.ceil(sortedStandings.length / 2)
      const winners = sortedStandings.slice(0, half)
      const losers = sortedStandings.slice(half)
      const matchesPayload: Array<Record<string, unknown>> = []
      let table = 1

      for (let i = 0; i < winners.length; i += 2) {
        const a = winners[i]
        const b = winners[i + 1] ?? null
        matchesPayload.push({
          tournament_id: existing.id,
          round: nextRound,
          bracket: 'winners',
          table_number: b ? (table <= MAX_TOURNAMENT_TABLES ? table++ : null) : null,
          white_user_id: a.user_id,
          black_user_id: b?.user_id ?? null,
          result: b ? null : 'bye',
          status: b ? 'pending' : 'confirmed',
        })
      }
      for (let i = 0; i < losers.length; i += 2) {
        const a = losers[i]
        const b = losers[i + 1] ?? null
        matchesPayload.push({
          tournament_id: existing.id,
          round: nextRound,
          bracket: 'losers',
          table_number: b ? (table <= MAX_TOURNAMENT_TABLES ? table++ : null) : null,
          white_user_id: a.user_id,
          black_user_id: b?.user_id ?? null,
          result: b ? null : 'bye',
          status: b ? 'pending' : 'confirmed',
        })
      }
      await client.from('tournament_matches').insert(matchesPayload)
      await client.from('tournaments').update({ phase: 'bracket', current_round: nextRound }).eq('id', existing.id)
    } else {
      const ranked = [...existing.standings].sort(
        (a, b) =>
          (b.eliminated_round ?? 999) - (a.eliminated_round ?? 999) ||
          b.swiss_points - a.swiss_points ||
          b.buchholz - a.buchholz
      )
      await Promise.all(
        ranked.map((entry, idx) =>
          client
            .from('tournament_standings')
            .update({ final_rank: idx + 1 })
            .eq('tournament_id', existing.id)
            .eq('user_id', entry.user_id)
        )
      )
      await client.from('tournaments').update({ phase: 'finished' }).eq('id', existing.id)
    }

    await initializeEvents()
  }

  return {
    events,
    eventsInitialized,
    loadError,
    setLoadError,
    weatherByEvent,
    setWeatherByEvent,
    tournamentsByEvent,
    playerNames,
    creatingEvent,
    deletingEventId,
    adminBusyUserId,
    eventManualCounts,
    setEventManualCounts,
    eventManualCountBusy,
    chatMessages,
    chatNames,
    chatRatings,
    chatSelectedMessage,
    setChatSelectedMessage,
    chatSendingEventId,
    chatCooldownUntil,
    createEvent,
    deleteEvent,
    restoreEvent,
    toggleRegistration,
    updateCoffeeCartForRegistration,
    updatePiecesForRegistration,
    updateClockForRegistration,
    setAttended,
    saveManualPlayerCount,
    kickParticipant,
    banParticipant,
    sendChatMessage,
    reportMatchScore,
    createOrAdvanceTournament,
  }
}