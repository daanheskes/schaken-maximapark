import { Card, CardContent, CardHeader } from '@ui/card'
import { Button } from '@ui/button'
import { Badge } from '@ui/badge'
import { CalendarIcon, MessageCircle } from 'lucide-react'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { getSafeDisplayName } from '@/lib/utils'
import { Switch } from '@ui/switch'

export interface RatingOption {
  id: string
  name: string
}

export interface Participant {
  id: string
  name: string
  email?: string
  isRegistered: boolean
  rating?: string
  org?: string
  hasPieces: boolean
  hasClock: boolean
  attended?: boolean
}

export interface EventItem {
  id: string
  date: Date
  time: string
  note?: string
  participants: Participant[]
  manualPlayerCount?: number | null
}

export interface ChatMessage {
  id: string
  event_id: string
  user_id: string | null
  message: string
  kind: 'preset' | 'withdrawal'
  created_at: string
}

export interface SundaySlot {
  date: Date
  dayName: string
}

export interface TimelineProps {
  isAuthenticated: boolean
  userId: string | null
  profile: { nickname: string; rating: 'Beginner' | 'Gevorderd' | 'Expert' } | null
  isAdmin: boolean
  onRequireAuth: () => void
  onOpenAccount: () => void
}

const getNextSundays = (count: number): SundaySlot[] => {
  const result: SundaySlot[] = []
  const today = new Date()

  const nextSunday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const dayOfWeek = nextSunday.getDay()
  const [startHour, startMinute] = '11:00'.split(':').map(Number)
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate(), startHour, startMinute)

  if (dayOfWeek === 0 && today < todayStart) {
    // Today is still upcoming, so use it as the first Sunday.
  } else if (dayOfWeek !== 0) {
    nextSunday.setDate(nextSunday.getDate() + (7 - dayOfWeek))
  } else {
    nextSunday.setDate(nextSunday.getDate() + 7)
  }

  for (let i = 0; i < count; i++) {
    const current = new Date(nextSunday)
    current.setDate(nextSunday.getDate() + i * 7)

    result.push({
      date: current,
      dayName: current.toLocaleDateString('nl-NL', {
        day: 'numeric',
        month: 'short',
      }),
    })
  }

  return result
}

const getPreviousSunday = (): Date => {
  const today = new Date()
  const previous = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const daysSinceSunday = previous.getDay() === 0 ? 7 : previous.getDay()
  previous.setDate(previous.getDate() - daysSinceSunday)
  return previous
}

const getEventStart = (event: EventItem): Date => {
  const [hour, minute] = event.time.split(':').map(Number)
  return new Date(event.date.getFullYear(), event.date.getMonth(), event.date.getDate(), hour, minute)
}

const isRegistrationClosed = (event: EventItem, now: Date): boolean =>
  now.getTime() >= getEventStart(event).getTime()

const isChatOpen = (event: EventItem, now: Date): boolean => {
  const start = getEventStart(event).getTime()
  return now.getTime() >= start - 2 * 60 * 60 * 1000 && now.getTime() <= start + 30 * 60 * 1000
}

const presetMessages = [
  'Ik ben er vandaag bij!',
  'Ik ben er binnen 10 minuten...',
  'Ik kom vandaag wat later...',
  'Ik kom helaas niet meer.',
]

const getCountdownLabel = (event: EventItem, now: Date): string => {
  const eventStart = getEventStart(event)
  const remainingMilliseconds = eventStart.getTime() - now.getTime()
  const sameDay =
    eventStart.getFullYear() === now.getFullYear() &&
    eventStart.getMonth() === now.getMonth() &&
    eventStart.getDate() === now.getDate()

  if (sameDay) {
    const remainingMinutes = Math.max(1, Math.ceil(remainingMilliseconds / (1000 * 60)))
    if (remainingMinutes < 60) return `Start in ${remainingMinutes} ${remainingMinutes === 1 ? 'minuut' : 'minuten'}`
    const remainingHours = Math.ceil(remainingMinutes / 60)
    return `Start in ${remainingHours} ${remainingHours === 1 ? 'uur' : 'uur'}`
  }

  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const eventUtc = Date.UTC(eventStart.getFullYear(), eventStart.getMonth(), eventStart.getDate())
  const days = Math.max(1, Math.round((eventUtc - todayUtc) / (1000 * 60 * 60 * 24)))
  return `Start over ${days} ${days === 1 ? 'dag' : 'dagen'}`
}

const getIsoWeek = (date: Date): number => {
  const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNumber = utcDate.getUTCDay() || 7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNumber)
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1))
  return Math.ceil((((utcDate.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}

const getWeekLabel = (date: Date): string => {
  const monday = new Date(date)
  const day = monday.getDay()
  monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  return `${monday.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}–${sunday.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}`
}

type PlayerRating = 'Beginner' | 'Gevorderd' | 'Expert'

const normalizeRating = (rating?: string): PlayerRating => {
  const normalized = rating?.trim().toLowerCase()
  if (normalized === 'beginner') return 'Beginner'
  if (normalized === 'gevorderd' || normalized === 'gevorderde') return 'Gevorderd'
  if (normalized === 'expert') return 'Expert'
  return 'Beginner'
}

const ratingChipClasses: Record<PlayerRating, string> = {
  Beginner: 'border-green-500/50 bg-green-950/60 text-green-300',
  Gevorderd: 'border-orange-500/50 bg-orange-950/60 text-orange-300',
  Expert: 'border-red-500/50 bg-red-950/60 text-red-300',
}

const ratingDotClasses: Record<PlayerRating, string> = {
  Beginner: 'bg-green-500',
  Gevorderd: 'bg-orange-500',
  Expert: 'bg-red-500',
}

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase()
}

const getChatTimestamp = (createdAt: string): string =>
  new Date(createdAt).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })

export default function Timeline({ isAuthenticated, userId, profile, isAdmin, onRequireAuth, onOpenAccount }: TimelineProps): React.JSX.Element {
  const [events, setEvents] = useState<EventItem[]>([])
  const testChatMode = new URLSearchParams(window.location.search).get('testchat') === '1'
  const [openParticipantDetails, setOpenParticipantDetails] = useState<Set<string>>(new Set())
  const [now, setNow] = useState(() => new Date())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adminEventId, setAdminEventId] = useState<string | null>(null)
  const [adminBusyUserId, setAdminBusyUserId] = useState<string | null>(null)
  const [eventManualCounts, setEventManualCounts] = useState<Record<string, string>>({})
  const [eventManualCountBusy, setEventManualCountBusy] = useState<string | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatNames, setChatNames] = useState<Record<string, string>>({})
  const [chatRatings, setChatRatings] = useState<Record<string, PlayerRating>>({})
  const [chatSelectedMessage, setChatSelectedMessage] = useState<Record<string, string>>({})
  const [chatSendingEventId, setChatSendingEventId] = useState<string | null>(null)
  const [chatCooldownUntil, setChatCooldownUntil] = useState<Record<string, number>>({})
  const [chatExpanded, setChatExpanded] = useState<Record<string, boolean>>({})
  const chatScrollRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const initializeRequestRef = useRef(0)
  const pendingPiecesRef = useRef(new Map<string, boolean>())
  const pendingClocksRef = useRef(new Map<string, boolean>())

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    Object.entries(chatExpanded).forEach(([eventId, isExpanded]) => {
      if (!isExpanded) return
      const chat = chatScrollRefs.current[eventId]
      if (chat) chat.scrollTop = chat.scrollHeight
    })
  }, [chatExpanded, chatMessages])

  const toggleParticipantDetails = (eventId: string): void => {
    setOpenParticipantDetails((previous) => {
      const next = new Set(previous)
      if (next.has(eventId)) next.delete(eventId)
      else next.add(eventId)
      return next
    })
  }

  useEffect(() => {
    if (openParticipantDetails.size === 0) return

    const closeParticipantDetailsOnOutsideClick = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-participant-details]')) return

      setOpenParticipantDetails(new Set())
    }

    document.addEventListener('pointerdown', closeParticipantDetailsOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeParticipantDetailsOnOutsideClick)
  }, [openParticipantDetails])

  const initializeEvents = useCallback(async (): Promise<void> => {
    const requestId = ++initializeRequestRef.current
    const upcoming = getNextSundays(4)
    const previousSunday = getPreviousSunday()
    const initialEvents: EventItem[] = [
      {
        id: `event-${previousSunday.getFullYear()}-${String(previousSunday.getMonth() + 1).padStart(2, '0')}-${String(previousSunday.getDate()).padStart(2, '0')}`,
        date: previousSunday,
        time: '11:00',
        note: '',
        participants: [],
      },
      ...upcoming.map(({ date }) => ({
        id: `event-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
        date,
        time: '11:00',
        note: '',
        participants: [],
      })),
    ]
    if (supabase) {
      const eventIds = initialEvents.map((event) => event.id)
      const { data: eventSettings } = await supabase
        .from('event_settings')
        .select('event_id,manual_player_count')
        .in('event_id', eventIds)
      const manualCountByEvent = new Map(
        (eventSettings ?? []).map((setting) => [setting.event_id, setting.manual_player_count as number | null])
      )
      initialEvents.forEach((event) => {
        event.manualPlayerCount = manualCountByEvent.get(event.id) ?? null
      })
      const { data: registrations, error: registrationsError } = await supabase
        .from('registrations')
        .select('event_id,user_id,has_pieces,has_clock,attended')
        .in('event_id', eventIds)

      if (registrationsError) {
        setLoadError('Aanmeldingen konden niet worden geladen. Controleer de Supabase-configuratie en databasepolicies.')
        setEvents(initialEvents)
        return
      }

      if (registrations && registrations.length > 0) {
        const userIds = [...new Set(registrations.map((registration) => registration.user_id))]
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id,nickname,rating')
          .in('id', userIds)
        if (profilesError) {
          setLoadError('Profielen konden niet worden geladen. Controleer de Supabase-configuratie en databasepolicies.')
        } else {
          setLoadError(null)
        }
        const profileByUser = new Map(profiles?.map((item) => [item.id, item]) ?? [])
        const emailByUser = new Map<string, string>()
        if (isAdmin) {
          const { data: eventParticipantRows } = await supabase.rpc('admin_list_event_participants', {
            p_event_ids: eventIds,
          })
          for (const row of (eventParticipantRows ?? []) as Array<{ participant_id: string; participant_email: string | null }>) {
            emailByUser.set(row.participant_id, row.participant_email ?? '')
          }
        }

        initialEvents.forEach((event) => {
          event.participants = registrations
            .filter((registration) => registration.event_id === event.id)
            .map((registration) => {
              const participantProfile = profileByUser.get(registration.user_id)
              return {
                id: registration.user_id,
                name: getSafeDisplayName(participantProfile?.nickname),
                email: emailByUser.get(registration.user_id),
                isRegistered: true,
                rating: participantProfile?.rating,
                hasPieces: registration.has_pieces,
                hasClock: registration.has_clock ?? false,
                attended: registration.attended,
              }
            })
        })
      } else {
        setLoadError(null)
      }

      const { data: messages, error: messagesError } = await supabase
        .from('event_chat_messages')
        .select('id,event_id,user_id,message,kind,created_at')
        .in('event_id', eventIds)
        .order('created_at', { ascending: true })

      if (messagesError) {
        setLoadError('De chat kon niet worden geladen.')
      } else {
        const loadedMessages = (messages ?? []) as ChatMessage[]
        setChatMessages(loadedMessages)
        const chatUserIds = [...new Set(loadedMessages.map((message) => message.user_id).filter((id): id is string => Boolean(id)))]
        if (chatUserIds.length > 0) {
          const { data: chatProfiles } = await supabase
            .from('profiles')
            .select('id,nickname,rating')
            .in('id', chatUserIds)
          setChatNames(Object.fromEntries((chatProfiles ?? []).map((item) => [item.id, getSafeDisplayName(item.nickname)])))
          setChatRatings(Object.fromEntries((chatProfiles ?? []).map((item) => [item.id, normalizeRating(item.rating)])))
        } else {
          setChatNames({})
          setChatRatings({})
        }
      }
    }

    if (requestId !== initializeRequestRef.current) return

    initialEvents.forEach((event) => {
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
      })
    })

    setEvents(initialEvents)
    setEventManualCounts(Object.fromEntries(initialEvents.map((event) => [event.id, event.manualPlayerCount == null ? '' : String(event.manualPlayerCount)])))
  }, [isAdmin])

  useEffect(() => {
    void initializeEvents()
  }, [initializeEvents])

  useEffect(() => {
    void initializeEvents()
  }, [profile?.nickname, profile?.rating, initializeEvents])

  useEffect(() => {
    if (!supabase) return
    const client = supabase

    const timelineChangesChannel = client
      .channel('timeline-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => void initializeEvents()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'registrations' },
        () => void initializeEvents()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_chat_messages' },
        () => void initializeEvents()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_settings' },
        () => void initializeEvents()
      )
      .subscribe()

    return () => {
      void client.removeChannel(timelineChangesChannel)
    }
  }, [initializeEvents])

  const toggleRegistration = async (eventId: string): Promise<void> => {
    if (!isAuthenticated || !userId) {
      onRequireAuth()
      return
    }
    if (!profile) {
      onOpenAccount()
      return
    }
    if (!supabase) return

    const event = events.find((item) => item.id === eventId)
    if (event && isRegistrationClosed(event, new Date()) && !event.participants.some((participant) => participant.id === userId)) {
      setLoadError('Inschrijven is niet meer mogelijk vanaf het starttijdstip van het speelmoment.')
      return
    }
    const isRegistered = event?.participants.some((participant) => participant.id === userId)
    if (isRegistered) {
      const { error } = await supabase
        .from('registrations')
        .delete()
        .eq('event_id', eventId)
        .eq('user_id', userId)
      if (error) {
        setLoadError('Uitschrijven is mislukt. Probeer het opnieuw.')
        return
      }
      setLoadError(null)
      await initializeEvents()
      return
    }

    const { error } = await supabase
      .from('registrations')
      .upsert({ event_id: eventId, user_id: userId, has_pieces: false, has_clock: false }, { onConflict: 'event_id,user_id' })
    if (error) {
      setLoadError('Inschrijven is mislukt. Controleer of je bent ingelogd en of de Supabase-databasepolicies juist zijn.')
      return
    }
    setLoadError(null)
    await initializeEvents()
  }

  const updatePiecesForRegistration = async (eventId: string, hasPieces: boolean): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return

    const key = `${eventId}:${userId}`
    pendingPiecesRef.current.set(key, hasPieces)
    setEvents((current) => current.map((event) => event.id === eventId
      ? {
          ...event,
          participants: event.participants.map((participant) => participant.id === userId
            ? { ...participant, hasPieces }
            : participant),
        }
      : event))

    const { error } = await supabase
      .from('registrations')
      .update({ has_pieces: hasPieces })
      .eq('event_id', eventId)
      .eq('user_id', userId)

    if (error) {
      pendingPiecesRef.current.delete(key)
      setEvents((current) => current.map((event) => event.id === eventId
        ? {
            ...event,
            participants: event.participants.map((participant) => participant.id === userId
              ? { ...participant, hasPieces: !hasPieces }
              : participant),
          }
        : event))
      setLoadError('Het aangeven van schaakstukken is mislukt.')
      return
    }
    setLoadError(null)
    await initializeEvents()
  }

  const updateClockForRegistration = async (eventId: string, hasClock: boolean): Promise<void> => {
    if (!isAuthenticated || !userId || !supabase) return

    const key = `${eventId}:${userId}`
    pendingClocksRef.current.set(key, hasClock)
    setEvents((current) => current.map((event) => event.id === eventId
      ? {
          ...event,
          participants: event.participants.map((participant) => participant.id === userId
            ? { ...participant, hasClock }
            : participant),
        }
      : event))

    const { error } = await supabase
      .from('registrations')
      .update({ has_clock: hasClock })
      .eq('event_id', eventId)
      .eq('user_id', userId)

    if (error) {
      pendingClocksRef.current.delete(key)
      setEvents((current) => current.map((event) => event.id === eventId
        ? {
            ...event,
            participants: event.participants.map((participant) => participant.id === userId
              ? { ...participant, hasClock: !hasClock }
              : participant),
          }
        : event))
      setLoadError('Het aangeven van een schaakklok is mislukt.')
      return
    }
    setLoadError(null)
    await initializeEvents()
  }

  const setAttended = async (eventId: string, userId: string, attended: boolean): Promise<void> => {
    if (!supabase) return
    setAdminBusyUserId(userId)
    const { error } = await supabase
      .from('registrations')
      .update({ attended })
      .eq('event_id', eventId)
      .eq('user_id', userId)
    setAdminBusyUserId(null)
    if (error) {
      setLoadError(`Aanwezigheid bevestigen is mislukt: ${error.message}`)
      return
    }
    await initializeEvents()
  }

  const saveManualPlayerCount = async (eventId: string): Promise<void> => {
    if (!supabase) return
    const rawValue = eventManualCounts[eventId]?.trim() ?? ''
    const parsedValue = rawValue === '' ? null : Number(rawValue)
    if (parsedValue !== null && (!Number.isInteger(parsedValue) || parsedValue < 0)) {
      setLoadError('Het handmatige spelersaantal moet een positief geheel getal of leeg zijn.')
      return
    }

    setEventManualCountBusy(eventId)
    const { error } = await supabase
      .from('event_settings')
      .upsert({ event_id: eventId, manual_player_count: parsedValue }, { onConflict: 'event_id' })
    setEventManualCountBusy(null)
    if (error) {
      setLoadError(`Handmatig spelersaantal opslaan is mislukt: ${error.message}`)
      return
    }
    setLoadError(null)
    await initializeEvents()
  }

  const kickParticipant = async (eventId: string, participant: Participant): Promise<void> => {
    if (!supabase || !window.confirm(`${participant.name} verwijderen uit dit speelmoment?`)) return
    setAdminBusyUserId(participant.id)
    const { error } = await supabase
      .from('registrations')
      .delete()
      .eq('event_id', eventId)
      .eq('user_id', participant.id)
    setAdminBusyUserId(null)
    if (error) {
      setLoadError(`Speler verwijderen is mislukt: ${error.message}`)
      return
    }
    await initializeEvents()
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
    if (error) {
      setLoadError(`Speler verbannen is mislukt: ${error.message}`)
      return
    }
    await initializeEvents()
  }

  const sendChatMessage = async (eventId: string): Promise<void> => {
    const message = chatSelectedMessage[eventId]
    if (!supabase || !isAuthenticated || !message) return
    setChatSendingEventId(eventId)
    const { error } = testChatMode
      ? await supabase.rpc('post_event_chat_message', {
          p_event_id: eventId,
          p_message: message,
          p_test: true,
        })
      : await supabase.rpc('post_event_chat_message', {
          p_event_id: eventId,
          p_message: message,
        })
    setChatSendingEventId(null)
    if (error) {
      setLoadError(`Bericht plaatsen mislukt: ${error.message}`)
      return
    }
    setChatCooldownUntil((current) => ({ ...current, [eventId]: Date.now() + 10 * 60 * 1000 }))
    setChatSelectedMessage((current) => ({ ...current, [eventId]: '' }))
    setNow(new Date())
    if (message === 'Ik kom helaas niet meer.') {
      await initializeEvents()
      return
    }
    await initializeEvents()
  }

  const sortedEvents = [...events].sort((a, b) => a.date.getTime() - b.date.getTime())
  const previousSundayTime = getPreviousSunday().getTime()
  const nextUpcomingEventId = sortedEvents.find((event) =>
    event.date.getTime() !== previousSundayTime &&
    getEventStart(event).getTime() >= now.getTime()
  )?.id

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex justify-between items-center mb-6">
      <h1 className="text-2xl sm:text-3xl font-bold text-white">Aankomende Speelmomenten</h1>
      </div>
      {loadError && (
        <div role="alert" className="mb-4 rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {loadError}
        </div>
      )}

      <div className="relative pl-10 space-y-4">
        <div className="absolute bottom-5 left-4 top-5 w-px bg-zinc-700" aria-hidden="true" />
        {sortedEvents.map((event, index) => {
            const week = getIsoWeek(event.date)
            const previousWeek = index > 0 ? getIsoWeek(sortedEvents[index - 1].date) : null
            const showWeekMarker = previousWeek !== week
            const isPreviousWeek = event.date.getTime() === getPreviousSunday().getTime()
            const isOnEventDay =
              event.date.getFullYear() === now.getFullYear() &&
              event.date.getMonth() === now.getMonth() &&
              event.date.getDate() === now.getDate()
            const minutesNow = now.getHours() * 60 + now.getMinutes()
            const isPlayingNow = isOnEventDay && minutesNow >= 11 * 60 && minutesNow <= 13 * 60
            const attendedPlayerCount = event.participants.filter((participant) => participant.attended).length
            const displayedPlayerCount = event.manualPlayerCount != null
              ? event.manualPlayerCount
              : attendedPlayerCount > 0
                ? attendedPlayerCount
                : null
            const registrationClosed = isRegistrationClosed(event, now)
            const previousSunday = getPreviousSunday()
            const testChatEvent = events
              .filter((item) => item.date.getTime() !== previousSunday.getTime())
              .sort((a, b) => a.date.getTime() - b.date.getTime())[0]
            const isEventParticipant = event.participants.some((participant) => participant.id === userId)
            const chatAvailable = isEventParticipant && (isChatOpen(event, now) || (testChatMode && testChatEvent?.id === event.id))
            const ownLatestChat = chatMessages
              .filter((message) => message.event_id === event.id && message.user_id === userId && message.kind === 'preset')
              .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
            const serverCooldownUntil = ownLatestChat
              ? new Date(ownLatestChat.created_at).getTime() + 10 * 60 * 1000
              : 0
            const cooldownUntil = Math.max(chatCooldownUntil[event.id] ?? 0, serverCooldownUntil)
            const cooldownSeconds = Math.min(10 * 60, Math.max(0, Math.ceil((cooldownUntil - now.getTime()) / 1000)))

            return (
              <div key={event.id} className={`relative ${isPreviousWeek ? 'opacity-75' : ''}`}>
                {showWeekMarker && (
                  <div className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-zinc-400">
                    <span>Week {week}</span>
                    <span className="h-px flex-1 bg-zinc-800" />
                    <span className="normal-case tracking-normal">{getWeekLabel(event.date)}</span>
                  </div>
                )}
                <div className="absolute -left-[30px] top-7 h-3 w-3 rounded-full border-2 border-zinc-950 bg-green-600" aria-hidden="true" />
                <Card className={isPreviousWeek ? 'border-zinc-800 bg-zinc-950 hover:border-zinc-700 transition-colors' : 'border-zinc-800 bg-zinc-900 hover:border-zinc-700 transition-colors'}>
                  <CardHeader className={`relative pb-3 ${chatAvailable ? 'pr-28 sm:pr-32' : ''}`}>
                    <div className="flex min-w-0 items-start gap-2 sm:gap-3">
                      <CalendarIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-zinc-400" />
                      <div>
                        <h2 className="text-base sm:text-xl font-semibold leading-tight text-white">
                          {event.date.toLocaleDateString('nl-NL', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'long',
                          })}{' '}
                          - {event.time}
                        </h2>
                        {event.note && <p className="text-zinc-400 text-sm">{event.note}</p>}
                      </div>
                    </div>
                    <div className="mt-2 ml-7 flex flex-wrap items-center gap-2">
                      {isPreviousWeek && (
                        <Badge variant="outline" className="border-zinc-600 bg-zinc-900 text-zinc-300">Vorige week</Badge>
                      )}
                      {nextUpcomingEventId === event.id && (
                        <Badge className="border-green-600/50 bg-green-950/70 px-2 py-0.5 text-xs text-green-300 sm:px-2.5 sm:py-1">
                          {getCountdownLabel(event, now)}
                        </Badge>
                      )}
                      {isPlayingNow && (
                        <Badge className="border-green-600/50 bg-green-950/70 text-green-300">
                          Nu aan het schaken{displayedPlayerCount != null ? ` · ${displayedPlayerCount} ${displayedPlayerCount === 1 ? 'speler' : 'spelers'}` : ''}
                        </Badge>
                      )}
                    </div>
                    {chatAvailable && (
                      <Button
                        variant="outline"
                        onClick={() => setChatExpanded((current) => ({ ...current, [event.id]: !current[event.id] }))}
                        aria-expanded={chatExpanded[event.id] ?? false}
                        className="absolute right-6 top-3 gap-1.5 border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                      >
                        <span>Chat</span>
                        <MessageCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </CardHeader>

                  <CardContent>
                    {event.participants.length === 0 ? (
                      <Badge
                        variant="outline"
                        className="mb-3 text-zinc-500 border-zinc-700 bg-transparent px-3 py-1 text-sm"
                      >
                        {isPreviousWeek ? 'Geen inschrijvingen' : 'Nog geen inschrijvingen'}
                      </Badge>
                    ) : (() => {
                      const groups: PlayerRating[] = ['Beginner', 'Gevorderd', 'Expert']
                      const chessSets = event.participants.filter((participant) => participant.hasPieces).length
                      const chessCapacity = chessSets * 2
                      const chessClocks = event.participants.filter((participant) => participant.hasClock).length
                      const hasEnoughChessPieces = chessCapacity >= event.participants.length
                      const missingChessSlots = Math.max(0, event.participants.length - chessCapacity)
                      const missingChessSets = Math.ceil(missingChessSlots / 2)

                      return (
                        <div className="group relative mb-3 w-fit" data-participant-details>
                          <button
                            type="button"
                            onClick={() => toggleParticipantDetails(event.id)}
                            aria-expanded={openParticipantDetails.has(event.id)}
                            className="flex flex-col items-start rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
                          >
                            <div className="flex items-center gap-1 flex-wrap">
                              {groups.map((rating) => {
                                const participants = event.participants.filter(
                                  (participant) => normalizeRating(participant.rating) === rating
                                )
                                if (participants.length === 0) return null

                                return (
                                  <div key={rating} className="flex items-center -space-x-2" aria-label={`${participants.length} ${rating}`}>
                                    {participants.slice(0, 4).map((participant) => (
                                      <span
                                        key={participant.id}
                                        title={participant.name}
                                        className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-semibold ${
                                          rating === 'Beginner'
                                            ? 'border-green-700 bg-green-500 text-green-950'
                                            : rating === 'Gevorderd'
                                              ? 'border-orange-700 bg-orange-500 text-orange-950'
                                              : 'border-red-700 bg-red-500 text-red-950'
                                        }`}
                                      >
                                        {participant.name.charAt(0).toUpperCase()}
                                      </span>
                                    ))}
                                    {participants.length > 4 && (
                                      <span
                                        className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-zinc-950 text-xs font-semibold ${
                                          rating === 'Beginner'
                                            ? 'bg-green-700 text-green-950'
                                            : rating === 'Gevorderd'
                                              ? 'bg-orange-700 text-orange-950'
                                              : 'bg-red-700 text-red-950'
                                        }`}
                                        title={`${participants.length - 4} meer ${rating.toLowerCase()} spelers`}
                                      >
                                        +{participants.length - 4}
                                      </span>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                            <span className="mt-1 text-sm font-medium text-zinc-300">
                              {event.participants.length} {event.participants.length === 1 ? 'speler' : 'spelers'} ingeschreven
                            </span>
                          </button>

                          <div className={`absolute left-0 top-full z-30 mt-2 w-max max-w-[min(42rem,calc(100vw-3rem))] rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl transition-opacity ${
                            openParticipantDetails.has(event.id)
                              ? 'visible opacity-100'
                              : 'invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100'
                          }`}>
                            <div className={`mb-3 rounded-md border px-2.5 py-1 text-xs font-medium ${
                              hasEnoughChessPieces
                                ? 'border-green-700 bg-green-950/50 text-green-300'
                                : 'border-amber-700 bg-amber-950/50 text-amber-300'
                            }`}>
                              {hasEnoughChessPieces
                                ? 'Voldoende schaakstukken'
                                : `Te weinig schaakstukken · nog ${missingChessSets} ${missingChessSets === 1 ? 'set' : 'sets'} nodig`}
                              {' · '}{chessSets} {chessSets === 1 ? 'set' : 'sets'} ({chessCapacity} spelers)
                              {` · ${chessClocks} ${chessClocks === 1 ? 'klok' : 'klokken'}`}
                            </div>
                            <div className="flex gap-4 flex-wrap">
                              {groups.map((rating) => {
                                const participants = event.participants.filter(
                                  (participant) => normalizeRating(participant.rating) === rating
                                )
                                if (participants.length === 0) return null

                                return (
                                  <div key={rating} className="min-w-32">
                                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-zinc-400">
                                      <span className={`h-2 w-2 rounded-full ${ratingDotClasses[rating]}`} />
                                      {rating}
                                    </div>
                                    <div className="flex gap-2 flex-wrap">
                                      {participants.map((participant) => (
                                        <div
                                          key={participant.id}
                                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm ${ratingChipClasses[rating]}`}
                                        >
                                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-[10px] font-semibold">
                                            {participant.name.charAt(0).toUpperCase()}
                                          </span>
                                          <span>{participant.name}</span>
                                          {participant.hasPieces && (
                                            <span className="text-[10px] text-zinc-300" title="Brengt een schaakstukken-set mee">
                                              ♟ set
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      )
                    })()}

                    <div className="mt-4 flex flex-col items-start gap-3">
                      {event.participants.some((participant) => participant.id === userId) && (
                        <>
                          <div className="flex items-center gap-2 text-sm text-zinc-300">
                            <Switch
                              id={`pieces-${event.id}`}
                              aria-label="Ik neem schaakstukken mee"
                              checked={event.participants.find((participant) => participant.id === userId)?.hasPieces ?? false}
                              onCheckedChange={(checked) => void updatePiecesForRegistration(event.id, checked)}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const hasPieces = event.participants.find((participant) => participant.id === userId)?.hasPieces ?? false
                                void updatePiecesForRegistration(event.id, !hasPieces)
                              }}
                              className="cursor-pointer text-left"
                            >
                              Ik neem schaakstukken mee
                            </button>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-zinc-300">
                            <Switch
                              id={`clock-${event.id}`}
                              aria-label="Ik neem een schaakklok mee"
                              checked={event.participants.find((participant) => participant.id === userId)?.hasClock ?? false}
                              onCheckedChange={(checked) => void updateClockForRegistration(event.id, checked)}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const hasClock = event.participants.find((participant) => participant.id === userId)?.hasClock ?? false
                                void updateClockForRegistration(event.id, !hasClock)
                              }}
                              className="cursor-pointer text-left"
                            >
                              Ik neem een schaakklok mee
                            </button>
                          </div>
                        </>
                      )}
                      <Button
                        type="button"
                        onClick={() => void toggleRegistration(event.id)}
                        disabled={registrationClosed && !event.participants.some((participant) => participant.id === userId)}
                        className={`font-[700] ${registrationClosed && !event.participants.some((participant) => participant.id === userId)
                          ? 'border border-zinc-700 bg-zinc-900 text-zinc-500'
                          : event.participants.some((participant) => participant.id === userId)
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : 'bg-green-600 hover:bg-green-700 text-white'}`}
                      >
                        {event.participants.some((participant) => participant.id === userId)
                          ? 'Uitschrijven'
                          : registrationClosed ? 'Inschrijven gesloten' : 'Inschrijven'}
                      </Button>
                    </div>
                    {chatAvailable && chatExpanded[event.id] && (
                      <div
                        ref={(element) => {
                          chatScrollRefs.current[event.id] = element
                        }}
                        className="mt-5 max-h-[400px] overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-3"
                      >
                        <h3 className="mb-2 text-sm font-semibold text-zinc-200">Chat voor dit speelmoment</h3>
                        <div className="mb-3 space-y-1">
                          {chatMessages.filter((message) => message.event_id === event.id && message.message !== 'Ik kom niet meer...').map((message) => (
                            message.kind === 'preset' ? (
                              <div key={message.id} className="flex items-start gap-2 text-sm text-zinc-300">
                                <span className="shrink-0 pt-0.5 text-xs text-zinc-500">{getChatTimestamp(message.created_at)}</span>
                                {(() => {
                                  const chatName = chatNames[message.user_id ?? ''] ?? 'Speler'
                                  const rating = chatRatings[message.user_id ?? ''] ?? 'Beginner'
                                  return (
                                    <>
                                      <span
                                        title={`${chatName} · ${rating}`}
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                                          rating === 'Beginner'
                                            ? 'bg-green-500 text-green-950'
                                            : rating === 'Gevorderd'
                                              ? 'bg-orange-500 text-orange-950'
                                              : 'bg-red-500 text-red-950'
                                        }`}
                                      >
                                        {getInitials(chatName)}
                                      </span>
                                      <p>
                                        <span className="font-medium text-zinc-100">{chatName}</span>
                                        {message.user_id === userId && (
                                          <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-black" style={{ backgroundColor: '#f5c518' }}>
                                            Jij
                                          </span>
                                        )}
                                        : {message.message}
                                      </p>
                                    </>
                                  )
                                })()}
                              </div>
                            ) : (
                              <p key={message.id} className="text-sm italic text-amber-300">
                                <span className="mr-2 text-xs not-italic text-zinc-500">{getChatTimestamp(message.created_at)}</span>
                                {message.user_id === userId && (
                                  <span className="mr-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold not-italic text-black" style={{ backgroundColor: '#f5c518' }}>
                                    Jij
                                  </span>
                                )}
                                {message.message}
                              </p>
                            )
                          ))}
                          {chatMessages.filter((message) => message.event_id === event.id).length === 0 && (
                            <p className="text-sm text-zinc-500">Nog geen berichten.</p>
                          )}
                        </div>
                        {isAuthenticated ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={chatSelectedMessage[event.id] ?? ''}
                              disabled={cooldownSeconds > 0 || chatSendingEventId === event.id}
                              onChange={(changeEvent) => setChatSelectedMessage((current) => ({ ...current, [event.id]: changeEvent.target.value }))}
                              className="min-w-52 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white disabled:text-zinc-500"
                            >
                              <option value="">Kies een bericht...</option>
                              {presetMessages.map((message) => <option key={message} value={message}>{message}</option>)}
                            </select>
                            <Button
                              onClick={() => void sendChatMessage(event.id)}
                              disabled={!chatSelectedMessage[event.id] || cooldownSeconds > 0 || chatSendingEventId === event.id}
                              className="bg-green-700 hover:bg-green-600"
                            >
                              Versturen
                            </Button>
                            {cooldownSeconds > 0 && (
                              <span className="text-xs text-zinc-400">
                                Opnieuw plaatsen over {Math.floor(cooldownSeconds / 60)}:{String(cooldownSeconds % 60).padStart(2, '0')}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500">Log in om een bericht te plaatsen.</p>
                        )}
                      </div>
                    )}
                    {isAdmin && (
                      <div className="relative mt-4 flex justify-end">
                        <Button variant="outline" onClick={() => setAdminEventId(adminEventId === event.id ? null : event.id)}>Beheer</Button>
                        {adminEventId === event.id && (
                          <div className="absolute bottom-full right-0 z-40 mb-2 grid w-full gap-2 rounded-md border border-zinc-700 bg-zinc-950 p-3 shadow-xl">
                            <div className="flex flex-wrap items-end gap-2 border-b border-zinc-800 pb-3">
                              <label className="grid gap-1 text-xs text-zinc-400">
                                Handmatig aantal spelers
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={eventManualCounts[event.id] ?? ''}
                                  onChange={(changeEvent) => setEventManualCounts((current) => ({ ...current, [event.id]: changeEvent.target.value }))}
                                  onBlur={() => void saveManualPlayerCount(event.id)}
                                  placeholder="Automatisch"
                                  className="w-36 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-white"
                                />
                              </label>
                              <Button
                                variant="outline"
                                disabled={eventManualCountBusy === event.id}
                                onClick={() => void saveManualPlayerCount(event.id)}
                              >
                                {eventManualCountBusy === event.id ? 'Opslaan...' : 'Aantal opslaan'}
                              </Button>
                            </div>
                            {event.participants.map((participant) => (
                              <div key={participant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 p-2">
                                <div className="min-w-0 text-sm text-zinc-300">
                                  <span className="font-medium text-white">{participant.name}</span>
                                  {participant.email && <span className="ml-2 text-zinc-400">{participant.email}</span>}
                                  <button
                                    type="button"
                                    disabled={adminBusyUserId === participant.id}
                                    onClick={() => void setAttended(event.id, participant.id, !(participant.attended ?? false))}
                                    className={`ml-2 rounded px-2 py-0.5 font-medium ${
                                      participant.attended
                                        ? 'bg-green-950 text-green-300 hover:bg-green-900'
                                        : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                                    }`}
                                  >
                                    {participant.attended ? 'aanwezig' : 'niet aanwezig'}
                                  </button>
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    variant="outline"
                                    disabled={adminBusyUserId === participant.id}
                                    onClick={() => void kickParticipant(event.id, participant)}
                                  >
                                    Kick
                                  </Button>
                                  <Button
                                    variant="outline"
                                    className="border-red-800 text-red-300"
                                    disabled={adminBusyUserId === participant.id}
                                    onClick={() => void banParticipant(participant)}
                                  >
                                    Verbannen
                                  </Button>
                                </div>
                              </div>
                            ))}
                            {event.participants.length === 0 && <p className="text-sm text-zinc-400">Geen ingeschreven spelers.</p>}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )
          })}
      </div>
    </div>
  )
}