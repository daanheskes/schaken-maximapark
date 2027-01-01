import {
  CHAT_POST_CLOSE_MS,
  CHAT_PRE_OPEN_MS,
  DAY_IN_MS,
  DEFAULT_DURATION_MINUTES,
  HOUR_IN_MS,
  MINUTE_IN_MS,
  PUBLIC_EVENT_MIN_LEAD_MS,
  PUBLIC_EVENT_MIN_PLAYERS,
} from './time'
import type { EventItem, EventTag, EventVisibility, PlayerRating } from './types'

export const EVENT_TAGS: EventTag[] = [
  'Standaard',
  'Toernooi',
  'Simultaan',
  'Workshop',
  'Masterclass',
]

export const getEventStart = (event: EventItem): Date => event.startsAt

export const getEventEnd = (event: EventItem): Date =>
  new Date(event.startsAt.getTime() + (event.durationMinutes || DEFAULT_DURATION_MINUTES) * MINUTE_IN_MS)

export const formatTimeHM = (date: Date): string =>
  date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })

export const formatDateForApi = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export const isRegistrationClosed = (event: EventItem, now: Date): boolean =>
  event.tag === 'Toernooi'
    ? event.tournamentStatus === 'finished' ||
      (event.tournamentStatus !== 'started' && now.getTime() >= getEventEnd(event).getTime())
    : now.getTime() >= getEventStart(event).getTime()

export const isTournamentWithdrawalClosed = (event: EventItem): boolean =>
  event.tag === 'Toernooi' && (event.tournamentStatus === 'started' || event.tournamentStatus === 'finished')

export const isChatOpen = (event: EventItem, now: Date): boolean => {
  const start = getEventStart(event).getTime()
  const end = getEventEnd(event).getTime()
  return now.getTime() >= start - CHAT_PRE_OPEN_MS && now.getTime() <= end + CHAT_POST_CLOSE_MS
}

export const isPublicThresholdMet = (event: EventItem, now: Date): boolean => {
  if (event.publishedByAdmin) return true
  const playerCount = event.participants.filter((p) => p.role === 'player').length
  const leadTimeMs = getEventStart(event).getTime() - now.getTime()
  return playerCount >= PUBLIC_EVENT_MIN_PLAYERS &&
    (leadTimeMs >= PUBLIC_EVENT_MIN_LEAD_MS || (event.tag === 'Toernooi' && event.tournamentStatus === 'started'))
}

export const canUserSeeEvent = (
  event: EventItem,
  now: Date,
  userId: string | null,
  isAdmin: boolean,
  isDirectLink = false
): boolean => {
  if (isAdmin) return true
  if (userId && event.createdBy === userId) return true
  if (userId && event.participants.some((participant) => participant.id === userId)) return true
  if (isDirectLink) return true
  if (event.visibility === 'private') return false
  return isPublicThresholdMet(event, now)
}

export const getCountdownLabel = (event: EventItem, now: Date): string => {
  const eventStart = getEventStart(event)
  const remainingMilliseconds = eventStart.getTime() - now.getTime()
  const sameDay =
    eventStart.getFullYear() === now.getFullYear() &&
    eventStart.getMonth() === now.getMonth() &&
    eventStart.getDate() === now.getDate()

  if (sameDay) {
    const remainingMinutes = Math.max(1, Math.ceil(remainingMilliseconds / MINUTE_IN_MS))
    if (remainingMinutes < 60) return `Start in ${remainingMinutes} ${remainingMinutes === 1 ? 'minuut' : 'minuten'}`
    const remainingHours = Math.ceil(remainingMinutes / 60)
    return `Start in ${remainingHours} ${remainingHours === 1 ? 'uur' : 'uur'}`
  }

  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const eventUtc = Date.UTC(eventStart.getFullYear(), eventStart.getMonth(), eventStart.getDate())
  const days = Math.max(1, Math.round((eventUtc - todayUtc) / DAY_IN_MS))
  return `Start over ${days} ${days === 1 ? 'dag' : 'dagen'}`
}

export const getIsoWeek = (date: Date): number => {
  const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNumber = utcDate.getUTCDay() || 7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNumber)
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1))
  return Math.ceil((((utcDate.getTime() - yearStart.getTime()) / DAY_IN_MS) + 1) / 7)
}

export const getWeekLabel = (date: Date): string => {
  const monday = new Date(date)
  const day = monday.getDay()
  monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  return `${monday.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}–${sunday.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}`
}

export const normalizeRating = (rating?: string): PlayerRating => {
  const normalized = rating?.trim().toLowerCase()
  if (normalized === 'beginner') return 'Beginner'
  if (normalized === 'gevorderd' || normalized === 'gevorderde') return 'Gevorderd'
  if (normalized === 'expert') return 'Expert'
  return 'Beginner'
}

export const normalizeTag = (tag?: string | null): EventTag =>
  EVENT_TAGS.includes(tag as EventTag) ? (tag as EventTag) : 'Standaard'

export const normalizeVisibility = (visibility?: string | null): EventVisibility =>
  visibility === 'public' ? 'public' : 'private'

export const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase()
}

export const getChatTimestamp = (createdAt: string): string =>
  new Date(createdAt).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })

export const formatLeadTimeRequirement = (hours = PUBLIC_EVENT_MIN_LEAD_MS / HOUR_IN_MS): string =>
  `minimaal ${PUBLIC_EVENT_MIN_PLAYERS} inschrijvers en als de starttijd over minstens ${hours} uur is`