import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getSafeDisplayName } from '@/lib/utils'
import {
  CHAT_COOLDOWN_MS,
  DEFAULT_DURATION_MINUTES,
  EVENTS_LOOKBACK_MS,
} from './time'
import {
  isRegistrationClosed,
  isTournamentWithdrawalClosed,
  formatDateForApi,
  formatTimeHM,
  normalizeRating,
  normalizeTag,
  normalizeVisibility,
} from './timeWindow'
import type {
  ChatMessage,
  CreateEventInput,
  EventItem,
  Participant,
  PlayerRating,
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
  const [loadError, setLoadError] = useState<string | null>(null)
  const [eventsInitialized, setEventsInitialized] = useState(false)
  const [adminBusyUserId, setAdminBusyUserId] = useState<string | null>(null)
  const [eventManualCounts, setEventManualCounts] = useState<Record<string, string>>({})
  const [eventManualCountBusy, setEventManualCountBusy] = useState<string | null>(null)
  const [creatingEvent, setCreatingEvent] = useState(false)
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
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
      setEventsInitialized(true)
      setLoadError(null)
      return
    }

    const eventIds = loadedEvents.map((event) => event.id)

    // Errors are ignored so the timeline keeps working before the tournament migration is applied.
    const [ownExtrasResult, offeringsResult, tournamentStatusResult] = await Promise.all([
      userId
        ? supabase
            .from('registrations')
            .select('event_id,brings_board,cart_extras')
            .eq('user_id', userId)
            .in('event_id', eventIds)
        : Promise.resolve({ data: [] }),
      supabase.rpc('get_cart_offerings', { p_event_ids: eventIds }),
      supabase.rpc('get_tournament_registration_statuses', { p_event_ids: eventIds }),
    ])
    const ownExtras = new Map(
      ((ownExtrasResult.data ?? []) as Array<{ event_id: string; brings_board: boolean; cart_extras: string[] }>).map(
        (row) => [row.event_id, row]
      )
    )
    const offerings = (offeringsResult.data ?? []) as Array<{ event_id: string; extras: string[] }>
    const tournamentStatuses = new Map(
      ((tournamentStatusResult.data ?? []) as Array<{ event_id: string; status: NonNullable<EventItem['tournamentStatus']> }>)
        .map((row) => [row.event_id, row.status])
    )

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

    loadedEvents.forEach((event) => {
      event.tournamentStatus = tournamentStatuses.get(event.id) ?? null
      event.cartOfferings = [...new Set(offerings.filter((o) => o.event_id === event.id).flatMap((o) => o.extras))]
      event.participants = participantRows
        .filter((r) => r.event_id === event.id)
        .map((r) => {
          const isBaristaEligible = Boolean(r.is_barista)
          const bringsCoffeeCart = isBaristaEligible && Boolean(r.brings_coffee_cart)
          const extras = r.user_id === userId ? ownExtras.get(event.id) : undefined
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
            bringsBoard: Boolean(extras?.brings_board),
            cartExtras: extras?.cart_extras ?? [],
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

    setEvents(loadedEvents)
    setEventsInitialized(true)
    setLoadError(tournamentStatusResult.error ? 'Toernooistatussen konden niet worden geladen.' : null)
    setEventManualCounts(
      Object.fromEntries(
        loadedEvents.map((event) => [event.id, event.manualPlayerCount == null ? '' : String(event.manualPlayerCount)])
      )
    )
  }, [isAdmin, selectedEventId, userId])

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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_chat_messages' }, () => void initializeEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_settings' }, () => void initializeEvents())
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

  const editEvent = async (event: EventItem, input: CreateEventInput): Promise<boolean> => {
    if (!supabase || !isAuthenticated || !userId) return false
    if (!isAdmin && event.createdBy !== userId) {
      setLoadError('Alleen de eigenaar of een beheerder kan dit speelmoment wijzigen.')
      return false
    }
    const startsAt = input.date === formatDateForApi(event.startsAt) && input.startTime === formatTimeHM(event.startsAt)
      ? event.startsAt
      : new Date(`${input.date}T${input.startTime}:00`)
    if (Number.isNaN(startsAt.getTime()) || formatDateForApi(startsAt) !== input.date || formatTimeHM(startsAt) !== input.startTime) {
      setLoadError('Ongeldige datum of starttijd.')
      return false
    }
    setEditingEventId(event.id)
    setLoadError(null)
    const { data, error } = await supabase.from('events')
      .update({
        title: input.title.trim(),
        starts_at: startsAt.toISOString(),
        duration_minutes: Math.max(30, Math.round(input.durationHours * 60)),
        tag: input.tag,
        visibility: input.visibility,
        published_by_admin: input.visibility === 'public' &&
          (event.visibility === 'public' ? event.publishedByAdmin : isAdmin),
      })
      .eq('id', event.id).select('id').maybeSingle()
    setEditingEventId(null)
    if (error || !data) {
      setLoadError(`Wijzigen mislukt: ${error?.message ?? 'speelmoment niet gevonden of geen toegang.'}`)
      return false
    }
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
    if (!event) {
      setLoadError('Speelmoment niet gevonden.')
      return
    }
    const isRegistered = event.participants.some((p) => p.id === userId)
    if (!isRegistered && isRegistrationClosed(event, new Date())) {
      setLoadError('Inschrijven is niet meer mogelijk voor dit speelmoment.')
      return
    }

    if (isRegistered && isTournamentWithdrawalClosed(event)) {
      setLoadError('Uitschrijven is niet meer mogelijk nadat het toernooi is gestart.')
      return
    }
    if (isRegistered) {
      const { error } = await supabase.from('registrations').delete().eq('event_id', eventId).eq('user_id', userId)
      if (error) {
        setLoadError(`Uitschrijven is mislukt: ${error.message}`)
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
      setLoadError(`Inschrijven is mislukt: ${error.message}`)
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

  const updateOwnExtras = async (
    eventId: string,
    local: Partial<Participant>,
    columns: Record<string, unknown>,
    errorMessage: string
  ): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? { ...event, participants: event.participants.map((p) => (p.id === userId ? { ...p, ...local } : p)) }
          : event
      )
    )
    const { error } = await supabase.from('registrations').update(columns).eq('event_id', eventId).eq('user_id', userId)
    await initializeEvents()
    if (error) setLoadError(errorMessage)
  }

  const updateBoardForRegistration = (eventId: string, bringsBoard: boolean): Promise<void> =>
    updateOwnExtras(eventId, { bringsBoard }, { brings_board: bringsBoard }, 'Het aangeven van een schaakbord is mislukt.')

  const updateCartExtrasForRegistration = (eventId: string, cartExtras: string[]): Promise<void> =>
    updateOwnExtras(eventId, { cartExtras }, { cart_extras: cartExtras }, 'Het aanpassen van het koffiekar-aanbod is mislukt.')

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
    const message = chatSelectedMessage[eventId]?.trim()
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

  return {
    events,
    eventsInitialized,
    loadError,
    setLoadError,
    creatingEvent,
    editingEventId,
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
    editEvent,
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
    updateBoardForRegistration,
    updateCartExtrasForRegistration,
  }
}