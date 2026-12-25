import { Card, CardContent, CardHeader } from '@ui/card'
import { Button } from '@ui/button'
import { Badge } from '@ui/badge'
import {
  CalendarIcon,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  MessagesCircle,
  Share2,
  Snowflake,
  Sun,
  type LucideIcon,
} from 'lucide-react'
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

interface WeatherSummary {
  temperature?: number
  precipitationProbability?: number
  precipitation?: number
  weatherCode?: number
  hourlyTemperatures: number[]
  hourlyPrecipitation: number[]
  hourlyPrecipitationProbability: number[]
  hourlyWeatherCodes: number[]
  isPast: boolean
}

export interface TimelineProps {
  isAuthenticated: boolean
  userId: string | null
  profile: { nickname: string; rating: 'Beginner' | 'Gevorderd' | 'Expert' } | null
  isAdmin: boolean
  selectedEventId?: string | null
  selectedEventTime?: string | null
  onRequireAuth: (eventId: string) => void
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

const formatDateForApi = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const getWeatherIcon = (weatherCode?: number, hasRain = false): LucideIcon => {
  if (weatherCode != null) {
    if (weatherCode >= 95) return CloudLightning
    if ((weatherCode >= 71 && weatherCode <= 77) || (weatherCode >= 85 && weatherCode <= 86)) return Snowflake
    if (weatherCode >= 51 && weatherCode <= 57) return CloudDrizzle
    if ((weatherCode >= 61 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82) || hasRain) return CloudRain
    if (weatherCode >= 45 && weatherCode <= 48) return CloudFog
  }
  if (weatherCode === 3) return Cloud
  if (weatherCode === 1 || weatherCode === 2) return CloudSun
  if (weatherCode === 0) return Sun
  return hasRain ? CloudRain : Cloud
}

const getWeatherDescription = (weatherCode?: number): string => {
  if (weatherCode == null) return 'Bewolkt'
  if (weatherCode === 0) return 'Zonnig'
  if (weatherCode === 1) return 'Overwegend zonnig'
  if (weatherCode === 2) return 'Licht bewolkt'
  if (weatherCode === 3) return 'Bewolkt'
  if (weatherCode >= 45 && weatherCode <= 48) return 'Mist'
  if (weatherCode >= 51 && weatherCode <= 57) return 'Motregen'
  if (weatherCode >= 61 && weatherCode <= 67) return 'Regen'
  if (weatherCode >= 71 && weatherCode <= 77) return 'Sneeuw'
  if (weatherCode >= 80 && weatherCode <= 82) return 'Regenbuien'
  if (weatherCode >= 85 && weatherCode <= 86) return 'Sneeuwbuien'
  if (weatherCode >= 95) return 'Onweer'
  return 'Bewolkt'
}

const getAverageWeatherCode = (weatherCodes: number[], fallback?: number): number | undefined => {
  if (weatherCodes.length === 0) return fallback

  const counts = new Map<number, number>()
  weatherCodes.forEach((code) => counts.set(code, (counts.get(code) ?? 0) + 1))
  const highestCount = Math.max(...counts.values())
  const mostCommonCodes = [...counts.entries()]
    .filter(([, count]) => count === highestCount)
    .map(([code]) => code)
  if (mostCommonCodes.length === 1) return mostCommonCodes[0]

  const roundedAverage = Math.round(
    weatherCodes.reduce((sum, code) => sum + code, 0) / weatherCodes.length
  )
  return mostCommonCodes.reduce((closest, code) =>
    Math.abs(code - roundedAverage) < Math.abs(closest - roundedAverage) ? code : closest
  )
}

export default function Timeline({ isAuthenticated, userId, profile, isAdmin, selectedEventId = null, selectedEventTime = null, onRequireAuth, onOpenAccount }: TimelineProps): React.JSX.Element {
  const [events, setEvents] = useState<EventItem[]>([])
  const [weatherByEvent, setWeatherByEvent] = useState<Record<string, WeatherSummary | null>>({})
  const [openParticipantDetails, setOpenParticipantDetails] = useState<Set<string>>(new Set())
  const [now, setNow] = useState(() => new Date())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [eventsInitialized, setEventsInitialized] = useState(false)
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
  const [weatherPopoverEventId, setWeatherPopoverEventId] = useState<string | null>(null)
  const [weatherPopoverHoveredEventId, setWeatherPopoverHoveredEventId] = useState<string | null>(null)
  const [weatherPopoverDismissedEventId, setWeatherPopoverDismissedEventId] = useState<string | null>(null)
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null)
  const chatScrollRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const initializeRequestRef = useRef(0)
  const pendingPiecesRef = useRef(new Map<string, boolean>())
  const pendingClocksRef = useRef(new Map<string, boolean>())
  const copiedFeedbackTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (copiedFeedbackTimerRef.current !== null) window.clearTimeout(copiedFeedbackTimerRef.current)
  }, [])

  const showCopiedFeedback = (eventId: string): void => {
    if (copiedFeedbackTimerRef.current !== null) window.clearTimeout(copiedFeedbackTimerRef.current)
    setCopiedEventId(eventId)
    copiedFeedbackTimerRef.current = window.setTimeout(() => {
      setCopiedEventId(null)
      copiedFeedbackTimerRef.current = null
    }, 3000)
  }

  const copyText = async (text: string): Promise<void> => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }

    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    if (!copied) throw new Error('Clipboard copy failed')
  }

  const shareEvent = async (event: EventItem): Promise<void> => {
    const day = String(event.date.getDate()).padStart(2, '0')
    const month = String(event.date.getMonth() + 1).padStart(2, '0')
    const year = event.date.getFullYear()
    const time = event.time.replace(':', '')
    const slug = `event-${day}-${month}-${year}-${time}`
    const url = new URL(`/moment/${encodeURIComponent(slug)}`, window.location.origin)
    const dateText = event.date.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })
    const text = `Kom je ook gezellig schaken in het Máximapark op ${dateText} om ${event.time}?`
    const clipboardText = `${text}\n${url.toString()}`
    const shareData = {
      title: `Speelmoment ${event.date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' })}`,
      text,
      url: url.toString(),
    }

    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches
    try {
      if (isTouchDevice && typeof navigator.share === 'function') {
        await navigator.share(shareData)
        return
      }
      await copyText(clipboardText)
      showCopiedFeedback(event.id)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (isTouchDevice && typeof navigator.share === 'function') {
        try {
          await copyText(clipboardText)
          showCopiedFeedback(event.id)
          return
        } catch {
          // Clipboard fallback below uses the standard load error.
        }
      }
      setLoadError('Delen is niet gelukt.')
    }
  }

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (events.length === 0) return

    const weatherClient = supabase
    if (!weatherClient) return

    let cancelled = false
    const loadWeather = async (): Promise<void> => {
      const eventIds = events.map((event) => event.id)
      const { data: rows, error } = await weatherClient
        .from('weather_cache')
        .select('event_id,weather,fetched_at')
        .in('event_id', eventIds)
      if (cancelled) return
      if (error) {
        setWeatherByEvent({})
        return
      }

      const today = new Date()
      const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
      const freshCutoff = Date.now() - 2 * 60 * 60 * 1000
      const cached = Object.fromEntries(
        (rows ?? [])
          .filter((row) => {
            const event = events.find((candidate) => candidate.id === row.event_id)
            if (!event) return false
            const eventDay = new Date(event.date.getFullYear(), event.date.getMonth(), event.date.getDate())
            return eventDay < todayDay || new Date(row.fetched_at).getTime() >= freshCutoff
          })
          .map((row) => [row.event_id, row.weather as WeatherSummary])
      )
      setWeatherByEvent(cached)

      const staleEvents = events.filter((event) => {
        const row = (rows ?? []).find((candidate) => candidate.event_id === event.id)
        const eventDay = new Date(event.date.getFullYear(), event.date.getMonth(), event.date.getDate())
        if (eventDay < todayDay) return !row
        return !row || new Date(row.fetched_at).getTime() < freshCutoff
      })
      if (staleEvents.length === 0) return

      await weatherClient.functions.invoke('refresh-weather', {
        body: {
          events: staleEvents.map((event) => ({
            id: event.id,
            date: formatDateForApi(event.date),
          })),
        },
      })
      if (cancelled) return

      const { data: refreshedRows } = await weatherClient
        .from('weather_cache')
        .select('event_id,weather')
        .in('event_id', staleEvents.map((event) => event.id))
      if (cancelled) return
      setWeatherByEvent((current) => ({
        ...current,
        ...Object.fromEntries((refreshedRows ?? []).map((row) => [row.event_id, row.weather as WeatherSummary]))
      }))
    }

    void loadWeather()
    return () => {
      cancelled = true
    }
  }, [events])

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

  useEffect(() => {
    if (weatherPopoverEventId == null) return

    const closeWeatherPopoverOnOutsideClick = (pointerEvent: PointerEvent): void => {
      const target = pointerEvent.target
      if (!(target instanceof Element)) return
      if (target.closest(`[data-weather-popover="${weatherPopoverEventId}"]`)) return
      setWeatherPopoverEventId(null)
    }

    document.addEventListener('pointerdown', closeWeatherPopoverOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeWeatherPopoverOnOutsideClick)
  }, [weatherPopoverEventId])

  const initializeEvents = useCallback(async (): Promise<void> => {
    const requestId = ++initializeRequestRef.current
    const upcoming = getNextSundays(4)
    const previousSunday = getPreviousSunday()
    let initialEvents: EventItem[] = [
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
    if (selectedEventId) {
      const dateMatch = /^event-(\d{4})-(\d{2})-(\d{2})$/.exec(selectedEventId)
      if (dateMatch) {
        const [, year, month, day] = dateMatch
        const targetDate = new Date(Number(year), Number(month) - 1, Number(day))
        if (
          targetDate.getFullYear() === Number(year) &&
          targetDate.getMonth() === Number(month) - 1 &&
          targetDate.getDate() === Number(day) &&
          !initialEvents.some((event) => event.id === selectedEventId)
        ) {
          initialEvents.push({
            id: selectedEventId,
            date: targetDate,
            time: selectedEventTime ?? '11:00',
            note: '',
            participants: [],
          })
        }
      }
      initialEvents = initialEvents
        .filter((event) => event.id === selectedEventId)
        .map((event) => ({ ...event, time: selectedEventTime ?? event.time }))
    }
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
        setEventsInitialized(true)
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
    setEventsInitialized(true)
    setEventManualCounts(Object.fromEntries(initialEvents.map((event) => [event.id, event.manualPlayerCount == null ? '' : String(event.manualPlayerCount)])))
  }, [isAdmin, selectedEventId, selectedEventTime])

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
      onRequireAuth(eventId)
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
    const { error } = await supabase.rpc('post_event_chat_message', {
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
    <div className="mx-auto w-full min-w-0 max-w-3xl">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">{selectedEventId ? 'Speelmoment' : 'Aankomende Speelmomenten'}</h1>
      </div>
      {loadError && (
        <div role="alert" className="mb-4 rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {loadError}
        </div>
      )}
      {selectedEventId && eventsInitialized && events.length === 0 && (
        <div className="rounded-md border border-zinc-800 bg-zinc-900 p-4 text-zinc-300">
          Dit speelmoment kon niet worden gevonden.
        </div>
      )}

      {(!selectedEventId || events.length > 0) && <div className="relative pl-10 space-y-4">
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
            const isEventParticipant = event.participants.some((participant) => participant.id === userId)
            const chatAvailable = isEventParticipant && isChatOpen(event, now)
            const weather = weatherByEvent[event.id]
            const weatherProbability = weather?.precipitationProbability
            const weatherPrecipitation = weather?.precipitation
            const rainExpected = weather != null && (
              weather.hourlyPrecipitation.some((amount) => amount > 0.1) ||
              (weather.hourlyPrecipitation.length === 0 && weatherPrecipitation != null && weatherPrecipitation > 0.1)
            )
            const rainConcern = !rainExpected && (
              weather != null &&
              !weather.isPast &&
              (
                (weatherProbability != null && weatherProbability >= 50) ||
                weather.hourlyPrecipitationProbability.some((probability) => probability >= 70)
              )
            )
            const averageWeatherCode = getAverageWeatherCode(weather?.hourlyWeatherCodes ?? [], weather?.weatherCode)
            const weatherDescription = getWeatherDescription(averageWeatherCode)
            const likelyNoRain = weather != null && !rainExpected && !rainConcern
            const weatherAmount = weatherPrecipitation != null
              ? `${weatherPrecipitation.toFixed(1).replace('.', ',')} mm`
              : null
            const weatherDetails = weather == null
              ? null
              : likelyNoRain
                ? weather.temperature != null ? `${Math.round(weather.temperature)} °C` : null
                : [
                    weatherDescription,
                    !weather.isPast && weatherProbability != null ? `${Math.round(weatherProbability)}% kans` : null,
                    weatherAmount,
                    weather.temperature != null ? `${Math.round(weather.temperature)} °C` : null,
                  ].filter(Boolean).join(' · ')
            const chanceLabel = weather && !weather.isPast && weatherProbability != null
              ? ` · ${Math.round(weatherProbability)}% kans`
              : ''
            const tempLabel = weather?.temperature != null
              ? ` · ${Math.round(weather.temperature)} °C`
              : ''
            const WeatherIcon = getWeatherIcon(averageWeatherCode, rainExpected)
            const showHourlyPrecipitationChart = weather != null
            const weatherPopoverVisible = weatherPopoverEventId === event.id
              || (weatherPopoverHoveredEventId === event.id && weatherPopoverDismissedEventId !== event.id)
            const ownLatestChat = chatMessages
              .filter((message) => message.event_id === event.id && message.user_id === userId && message.kind === 'preset')
              .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
            const serverCooldownUntil = ownLatestChat
              ? new Date(ownLatestChat.created_at).getTime() + 10 * 60 * 1000
              : 0
            const cooldownUntil = Math.max(chatCooldownUntil[event.id] ?? 0, serverCooldownUntil)
            const cooldownSeconds = Math.min(10 * 60, Math.max(0, Math.ceil((cooldownUntil - now.getTime()) / 1000)))

            return (
              <div key={event.id} className="relative">
                {showWeekMarker && (
                  <div className={`mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-zinc-400`}>
                    <span>Week {week}</span>
                    <span className="h-px flex-1 bg-zinc-800" />
                    <span className="normal-case tracking-normal">{getWeekLabel(event.date)}</span>
                  </div>
                )}
                <div
                  className={`absolute -left-[30px] top-7 h-3 w-3 rounded-full border-2 border-zinc-950 opacity-100 ${isPreviousWeek ? 'bg-zinc-500' : 'bg-green-600'}`}
                  aria-hidden="true"
                />
                <Card id={`event-${event.id}`} className={`relative ${weatherPopoverEventId === event.id ? 'z-[100]' : 'z-0'} hover:z-[100] focus-within:z-[100] ${isPreviousWeek ? 'border-zinc-800 bg-zinc-950 hover:border-zinc-700 transition-colors' : 'border-zinc-800 bg-zinc-900 hover:border-zinc-700 transition-colors'}`}>
                  <CardHeader className={`relative pb-3 ${chatAvailable ? 'pr-28 sm:pr-32' : ''}`}>
                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                      {weatherDetails != null ? (
                        <div
                          className="group/weather relative shrink-0"
                          data-weather-popover={event.id}
                          onMouseEnter={() => {
                            setWeatherPopoverHoveredEventId(event.id)
                            setWeatherPopoverDismissedEventId((current) => current === event.id ? null : current)
                          }}
                          onMouseLeave={() => {
                            setWeatherPopoverHoveredEventId((current) => current === event.id ? null : current)
                            setWeatherPopoverDismissedEventId((current) => current === event.id ? null : current)
                          }}
                          onFocus={() => setWeatherPopoverHoveredEventId(event.id)}
                          onBlur={(focusEvent) => {
                            if (focusEvent.currentTarget.contains(focusEvent.relatedTarget as Node | null)) return
                            setWeatherPopoverHoveredEventId((current) => current === event.id ? null : current)
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (weatherPopoverEventId === event.id) {
                                setWeatherPopoverEventId(null)
                                setWeatherPopoverDismissedEventId(event.id)
                                return
                              }
                              setWeatherPopoverEventId(event.id)
                              setWeatherPopoverDismissedEventId(null)
                            }}
                            aria-expanded={weatherPopoverEventId === event.id}
                            aria-label={`Weersverwachting voor 11:00 tot 13:00: ${weatherDetails}`}
                            className={`flex items-center gap-1 rounded-md px-1.5 py-1 ${
                              rainExpected || rainConcern ? 'text-sky-400' : 'text-zinc-400'
                            } transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 ${
                              weatherPopoverEventId === event.id ? 'bg-zinc-700/80 ring-1 ring-zinc-600' : ''
                            }`}
                          >
                            <span>
                              <WeatherIcon className="h-5 w-5" />
                            </span>
                            {weather?.temperature != null && (
                              <span className="text-sm font-medium">{Math.round(weather.temperature)}°</span>
                            )}
                          </button>
                          <div
                            className={`absolute left-0 top-full z-[100] mt-2 w-72 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm shadow-2xl ${
                              weatherPopoverVisible ? 'pointer-events-auto block' : 'pointer-events-none hidden'
                            }`}
                            role="tooltip"
                          >
                            <p className="mb-1 font-medium text-zinc-200">Weersverwachting 11:00–13:00</p>
                            <p className="text-zinc-300">
                              {weatherDescription}
                              {rainExpected || rainConcern ? chanceLabel : ''}
                              {tempLabel}
                            </p>
                            {showHourlyPrecipitationChart && (
                              <div className="mt-3">
                                <p className="mb-2 text-xs text-zinc-400">
                                  {weather?.isPast ? 'Gemeten neerslag per uur' : 'Verwachte neerslag per uur'}
                                </p>
                                <div className="flex h-20 items-end gap-3 rounded-md bg-zinc-900 px-2 pt-2">
                                  {['11:00', '12:00', '13:00'].map((hour, index) => {
                                    const amount = weather?.hourlyPrecipitation[index] ?? 0
                                    const probability = weather?.hourlyPrecipitationProbability[index] ?? 0
                                    const mmFactor = Math.min(1, Math.sqrt(Math.max(0, amount) / 5))
                                    const probFactor = 0.25 + 0.75 * Math.min(1, Math.max(0, probability / 100))
                                    const impactScore = amount <= 0.1 ? 0 : mmFactor * probFactor
                                    const hasProbSignal = !weather?.isPast && amount <= 0.1 && probability >= 35
                                    const hasActivity = weather?.isPast ? amount > 0.1 : impactScore > 0 || hasProbSignal
                                    const heightPercent = weather?.isPast
                                      ? amount > 0.1
                                        ? Math.max(8, Math.min(100, Math.sqrt(amount / 5) * 100))
                                        : 3
                                      : impactScore > 0
                                        ? Math.max(8, Math.min(100, impactScore * 100))
                                        : hasProbSignal
                                          ? 10
                                          : 3
                                    const height = `${heightPercent}%`
                                    const barClass = impactScore > 0
                                      ? probability >= 60
                                        ? 'w-full rounded-sm bg-sky-500'
                                        : 'w-full rounded-sm bg-sky-500/55'
                                      : hasProbSignal
                                        ? 'w-full rounded-sm bg-zinc-500/70'
                                        : 'w-full rounded-sm bg-zinc-600'
                                    const label = weather?.isPast
                                      ? `${amount.toFixed(1).replace('.', ',')} mm`
                                      : `${Math.round(probability)}% · ${amount.toFixed(1).replace('.', ',')} mm`
                                    return (
                                      <div key={hour} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                                        <span className="whitespace-nowrap text-[9px] text-zinc-300">{label}</span>
                                        <div
                                          className={barClass}
                                          style={{ height }}
                                          title={`${hour}: ${label}`}
                                        />
                                        <span className="text-[10px] text-zinc-500">{hour.slice(0, 2)}u</span>
                                      </div>
                                    )
                                  })}
                                </div>
                                <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-zinc-400">
                                  {[0, 1, 2].map((index) => {
                                    const temperature = weather?.hourlyTemperatures[index]
                                    const HourWeatherIcon = getWeatherIcon(
                                      weather?.hourlyWeatherCodes[index],
                                      (weather?.hourlyPrecipitation[index] ?? 0) > 0.1
                                    )
                                    return (
                                      <span key={index} className="flex items-center justify-center gap-1">
                                        <span title={temperature != null ? `${getWeatherDescription(weather?.hourlyWeatherCodes[index])}, ${Math.round(temperature)} °C` : undefined}>
                                          <HourWeatherIcon className="h-3.5 w-3.5 shrink-0" />
                                        </span>
                                        {temperature != null ? `${Math.round(temperature)} °C` : '–'}
                                      </span>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <CalendarIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-zinc-400" />
                      )}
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
                    {chatAvailable && (
                      <Button
                        variant="outline"
                        onClick={() => setChatExpanded((current) => ({ ...current, [event.id]: !current[event.id] }))}
                        aria-expanded={chatExpanded[event.id] ?? false}
                        className="absolute right-6 top-3 gap-1.5 border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                      >
                        <span>Chat</span>
                        <MessagesCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </CardHeader>

                  <CardContent>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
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

                          <div className={`absolute left-0 top-full z-30 mt-2 w-max max-w-[calc(100vw-5rem)] rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl transition-opacity sm:max-w-[min(42rem,calc(100vw-3rem))] ${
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

                    {(isEventParticipant || !registrationClosed) && (
                      <div className="mt-4 flex flex-col items-start gap-3">
                      {isEventParticipant && (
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
                      {!(registrationClosed && !isEventParticipant) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            onClick={() => void toggleRegistration(event.id)}
                            className={`font-[700] ${isEventParticipant
                              ? 'bg-red-600 hover:bg-red-700 text-white'
                              : 'bg-green-600 hover:bg-green-700 text-white'}`}
                          >
                            {isEventParticipant
                              ? 'Uitschrijven'
                              : 'Inschrijven'}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void shareEvent(event)}
                            className="gap-2"
                          >
                            {copiedEventId === event.id ? 'Gekopieerd naar klembord' : 'Delen'}
                            <Share2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                      </div>
                    )}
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
                            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                              <h3 className="font-semibold text-white">Beheerpaneel</h3>
                              <Button variant="ghost" onClick={() => setAdminEventId(null)}>Sluiten</Button>
                            </div>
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
      </div>}
    </div>
  )
}