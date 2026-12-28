import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@ui/button'
import { supabase } from '@/lib/supabase'
import { ConfirmDeleteModal } from './timeline/ConfirmDeleteModal'
import { CreateEventModal } from './timeline/createEventModal'
import { DeletedEventsSection } from './timeline/DeletedEventsSection'
import { EventCard } from './timeline/EventCard'
import { MINUTE_IN_MS, SECOND_IN_MS, WEATHER_CACHE_TTL_MS } from './timeline/time'
import {
  canUserSeeEvent,
  formatDateForApi,
  formatTimeHM,
  getEventStart,
  getIsoWeek,
  getWeekLabel,
} from './timeline/timeWindow'
import { useTimelineData } from './timeline/useTimelineData'
import type { EventItem, TimelineProps, WeatherSummary } from './timeline/types'

export type { RatingOption, Participant, EventItem, ChatMessage, TimelineProps } from './timeline/types'

const isFixedRecurringEvent = (event: EventItem): boolean => {
  const start = getEventStart(event)
  const isSunday1300 = start.getDay() === 0 && start.getHours() === 13 && start.getMinutes() === 0
  const hasFixedIdPattern = /^maximapark-\d{8}-1300$/i.test(event.id)
  return hasFixedIdPattern || (isSunday1300 && !event.createdBy)
}

export default function Timeline({
  isAuthenticated,
  userId,
  profile,
  isAdmin,
  selectedEventId = null,
  onRequireAuth,
  onOpenAccount,
}: TimelineProps): React.JSX.Element {
  const {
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
  } = useTimelineData({
    isAuthenticated,
    userId,
    profile,
    isAdmin,
    selectedEventId,
    onRequireAuth,
    onOpenAccount,
  })

  const [now, setNow] = useState(() => new Date())
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<EventItem | null>(null)
  const [openParticipantDetails, setOpenParticipantDetails] = useState<Set<string>>(new Set())
  const [adminEventId, setAdminEventId] = useState<string | null>(null)
  const [chatExpanded, setChatExpanded] = useState<Record<string, boolean>>({})
  const [weatherPopoverEventId, setWeatherPopoverEventId] = useState<string | null>(null)
  const [weatherPopoverHoveredEventId, setWeatherPopoverHoveredEventId] = useState<string | null>(null)
  const [weatherPopoverDismissedEventId, setWeatherPopoverDismissedEventId] = useState<string | null>(null)
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null)
  const copiedFeedbackTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (copiedFeedbackTimerRef.current !== null) window.clearTimeout(copiedFeedbackTimerRef.current)
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), SECOND_IN_MS)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (events.length === 0 || !supabase) return
    const weatherClient = supabase
    let cancelled = false

    const loadWeather = async (): Promise<void> => {
      const eventIds = events.map((e) => e.id)
      const { data: rows, error } = await weatherClient
        .from('weather_cache')
        .select('event_id,weather,fetched_at')
        .in('event_id', eventIds)
      if (cancelled || error) return

      const freshCutoff = Date.now() - WEATHER_CACHE_TTL_MS
      const cached = Object.fromEntries(
        (rows ?? [])
          .filter((row) => new Date(row.fetched_at).getTime() >= freshCutoff)
          .map((row) => [row.event_id, row.weather as WeatherSummary])
      )
      setWeatherByEvent(cached)

      const staleEvents = events.filter((e) => !cached[e.id])
      if (staleEvents.length === 0) return

      await weatherClient.functions.invoke('refresh-weather', {
        body: { events: staleEvents.map((e) => ({ id: e.id, date: formatDateForApi(e.startsAt) })) },
      })
      if (cancelled) return

      const { data: refreshedRows } = await weatherClient
        .from('weather_cache')
        .select('event_id,weather')
        .in('event_id', staleEvents.map((e) => e.id))
      if (cancelled) return
      setWeatherByEvent((current) => ({
        ...current,
        ...Object.fromEntries((refreshedRows ?? []).map((row) => [row.event_id, row.weather as WeatherSummary])),
      }))
    }

    void loadWeather()
    return () => {
      cancelled = true
    }
  }, [events, setWeatherByEvent])

  const canDeleteEventForUser = (event: EventItem): boolean => {
    if (isFixedRecurringEvent(event)) return false
    return isAdmin || (Boolean(userId) && event.createdBy === userId)
  }

  const handleConfirmDeleteEvent = async (): Promise<void> => {
    if (!pendingDeleteEvent) return
    const target = pendingDeleteEvent
    const wasSelected = selectedEventId === target.id

    setPendingDeleteEvent(null)

    const ok = await deleteEvent(target)
    if (!ok) {
      setPendingDeleteEvent(target)
      return
    }

    if (wasSelected) {
      window.history.pushState({}, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }

  const shareEvent = async (event: EventItem): Promise<void> => {
    const start = getEventStart(event)
    const timeLabel = formatTimeHM(start)
    const url = new URL(`/evenement/${encodeURIComponent(event.id)}`, window.location.origin)
    const text = `Kom je ook schaken bij ${event.title} op ${start.toLocaleDateString('nl-NL')} om ${timeLabel}?`
    try {
      await navigator.clipboard?.writeText(`${text}\n${url.toString()}`)
      setCopiedEventId(event.id)
      if (copiedFeedbackTimerRef.current !== null) window.clearTimeout(copiedFeedbackTimerRef.current)
      copiedFeedbackTimerRef.current = window.setTimeout(() => setCopiedEventId(null), 3000)
    } catch {
      setLoadError('Delen is niet gelukt.')
    }
  }

  const visibleEvents = events
    .filter((event) => !event.deletedAt && !event.isArchived)
    .filter((event) => canUserSeeEvent(event, now, userId, isAdmin))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const activeDeletedEvents = events
    .filter((event) => Boolean(event.deletedAt || event.isArchived))
    .filter((event) => canDeleteEventForUser(event))
    .filter((event) => {
      const endMs = getEventStart(event).getTime() + event.durationMinutes * MINUTE_IN_MS
      return endMs > now.getTime()
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const nextUpcomingEventId = visibleEvents.find((e) => getEventStart(e).getTime() >= now.getTime())?.id

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          {selectedEventId ? 'Speelmoment' : 'Aankomende Speelmomenten'}
        </h1>
        {!selectedEventId && (
          <Button type="button" onClick={() => setCreateModalOpen(true)} className="bg-green-600 hover:bg-green-700 text-white">
            Evenement toevoegen
          </Button>
        )}
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {loadError}
        </div>
      )}

      {eventsInitialized && visibleEvents.length === 0 && !loadError && (
        <div className="rounded-md border border-zinc-800 bg-zinc-900 p-4 text-zinc-300">
          Er zijn momenteel geen zichtbare speelmomenten.
        </div>
      )}

      {visibleEvents.length > 0 && (
        <div className="relative space-y-4 pl-10">
          <div className="absolute bottom-5 left-4 top-5 w-px bg-zinc-700" aria-hidden="true" />
          {visibleEvents.map((event, index) => {
            const eventStart = getEventStart(event)
            const week = getIsoWeek(eventStart)
            const previousWeek = index > 0 ? getIsoWeek(getEventStart(visibleEvents[index - 1])) : null
            const showWeekMarker = previousWeek !== week
            const isPastEvent = eventStart.getTime() + event.durationMinutes * MINUTE_IN_MS < now.getTime()
            const weatherOpen = weatherPopoverEventId === event.id
            const weatherVisible =
              weatherOpen || (weatherPopoverHoveredEventId === event.id && weatherPopoverDismissedEventId !== event.id)
            const allowDelete = canDeleteEventForUser(event)

            return (
              <div key={event.id} className="relative">
                {showWeekMarker && (
                  <div className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-zinc-400">
                    <span>Week {week}</span>
                    <span className="h-px flex-1 bg-zinc-800" />
                    <span className="normal-case tracking-normal">{getWeekLabel(eventStart)}</span>
                  </div>
                )}
                <div
                  className={`absolute -left-[30px] top-7 h-3 w-3 rounded-full border-2 border-zinc-950 ${
                    isPastEvent ? 'bg-zinc-500' : 'bg-green-600'
                  }`}
                  aria-hidden="true"
                />
                <EventCard
                  event={event}
                  now={now}
                  userId={userId}
                  isAuthenticated={isAuthenticated}
                  isAdmin={isAdmin}
                  isNextUpcoming={nextUpcomingEventId === event.id}
                  weather={weatherByEvent[event.id]}
                  tournament={tournamentsByEvent[event.id]}
                  playerNames={playerNames}
                  weatherOpen={weatherOpen}
                  weatherVisible={weatherVisible}
                  onToggleWeatherOpen={() => {
                    if (weatherOpen) {
                      setWeatherPopoverEventId(null)
                      setWeatherPopoverDismissedEventId(event.id)
                      return
                    }
                    setWeatherPopoverEventId(event.id)
                    setWeatherPopoverDismissedEventId(null)
                  }}
                  onWeatherHoverChange={(hovered) => {
                    setWeatherPopoverHoveredEventId(hovered ? event.id : null)
                    setWeatherPopoverDismissedEventId((cur) => (cur === event.id ? null : cur))
                  }}
                  onWeatherFocusChange={(focused) => setWeatherPopoverHoveredEventId(focused ? event.id : null)}
                  detailsOpen={openParticipantDetails.has(event.id)}
                  onToggleDetails={() =>
                    setOpenParticipantDetails((prev) => {
                      const next = new Set(prev)
                      if (next.has(event.id)) next.delete(event.id)
                      else next.add(event.id)
                      return next
                    })
                  }
                  chatExpanded={chatExpanded[event.id] ?? false}
                  onToggleChatExpanded={() => setChatExpanded((cur) => ({ ...cur, [event.id]: !cur[event.id] }))}
                  chatMessages={chatMessages}
                  chatNames={chatNames}
                  chatRatings={chatRatings}
                  chatSelectedMessage={chatSelectedMessage[event.id] ?? ''}
                  chatSending={chatSendingEventId === event.id}
                  chatCooldownUntil={chatCooldownUntil[event.id] ?? 0}
                  onSelectChatMessage={(msg) => setChatSelectedMessage((cur) => ({ ...cur, [event.id]: msg }))}
                  onSendChatMessage={() => void sendChatMessage(event.id)}
                  onReportMatchScore={reportMatchScore}
                  onStartOrAdvanceTournament={() => createOrAdvanceTournament(event.id)}
                  copied={copiedEventId === event.id}
                  onShare={() => void shareEvent(event)}
                  canDeleteEvent={allowDelete}
                  isDeletingEvent={deletingEventId === event.id}
                  onDeleteEvent={allowDelete ? () => setPendingDeleteEvent(event) : undefined}
                  onToggleRegistration={() => void toggleRegistration(event.id)}
                  onUpdateCoffeeCart={(brings) => void updateCoffeeCartForRegistration(event.id, brings)}
                  onUpdatePieces={(hasPieces) => void updatePiecesForRegistration(event.id, hasPieces)}
                  onUpdateClock={(hasClock) => void updateClockForRegistration(event.id, hasClock)}
                  adminOpen={adminEventId === event.id}
                  onToggleAdminOpen={() => setAdminEventId((cur) => (cur === event.id ? null : event.id))}
                  adminBusyUserId={adminBusyUserId}
                  manualCountValue={eventManualCounts[event.id] ?? ''}
                  isSavingManualCount={eventManualCountBusy === event.id}
                  onManualCountChange={(val) => setEventManualCounts((cur) => ({ ...cur, [event.id]: val }))}
                  onSaveManualCount={() => void saveManualPlayerCount(event.id)}
                  onSetAttended={(uid, attended) => void setAttended(event.id, uid, attended)}
                  onKickParticipant={(p) => void kickParticipant(event.id, p)}
                  onBanParticipant={(p) => void banParticipant(p)}
                />
              </div>
            )
          })}
        </div>
      )}

      <DeletedEventsSection
        events={activeDeletedEvents}
        deletingEventId={deletingEventId}
        onRestoreEvent={restoreEvent}
      />

      <ConfirmDeleteModal
        isOpen={pendingDeleteEvent !== null}
        eventTitle={pendingDeleteEvent?.title ?? null}
        hasOtherParticipants={
          pendingDeleteEvent
            ? pendingDeleteEvent.participants.some((p) => p.id !== userId)
            : false
        }
        isSubmitting={pendingDeleteEvent !== null && deletingEventId === pendingDeleteEvent.id}
        onCancel={() => setPendingDeleteEvent(null)}
        onConfirm={() => void handleConfirmDeleteEvent()}
      />

      <CreateEventModal
        isOpen={createModalOpen}
        isAdmin={isAdmin}
        isSubmitting={creatingEvent}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={createEvent}
      />
    </div>
  )
}