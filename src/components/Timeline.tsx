import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@ui/button'
import { navigate } from '@/lib/navigate'
import { TournamentPanel } from './tournament/TournamentPanel'
import { ConfirmDeleteModal } from './timeline/ConfirmDeleteModal'
import { CreateEventModal } from './timeline/createEventModal'
import { DeletedEventsSection } from './timeline/DeletedEventsSection'
import { EventCard } from './timeline/EventCard'
import { MINUTE_IN_MS, SECOND_IN_MS } from './timeline/time'
import {
  canUserSeeEvent,
  formatTimeHM,
  getEventStart,
  getIsoWeek,
  getWeekLabel,
} from './timeline/timeWindow'
import { useForecast } from './timeline/useForecast'
import { useEventWeather } from './timeline/useEventWeather'
import { useTimelineData } from './timeline/useTimelineData'
import { summarizeWeather } from './timeline/weather'
import type { EventItem, TimelineProps } from './timeline/types'

export type { RatingOption, Participant, EventItem, ChatMessage, TimelineProps } from './timeline/types'

const isFixedRecurringEvent = (event: EventItem): boolean => {
  const start = getEventStart(event)
  const isSunday1300 = start.getDay() === 0 && start.getHours() === 13 && start.getMinutes() === 0
  const hasFixedIdPattern = /^maximapark-\d{8}-1300$/i.test(event.id)
  return hasFixedIdPattern || (isSunday1300 && !event.createdBy)
}

function dateFromEventId(eventId: string): Date | null {
  const iso = /^(?:event-|maximapark-)(\d{4})-(\d{2})-(\d{2})(?:-\d{4})?$/i.exec(eventId)
  const compact = /^maximapark-(\d{4})(\d{2})(\d{2})-\d{4}$/i.exec(eventId)
  const match = iso ?? compact
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null
}

export default function Timeline({
  isAuthenticated,
  userId,
  profile,
  isAdmin,
  selectedEventId = null,
  tournamentView = false,
  onRequireAuth,
  onOpenAccount,
}: TimelineProps): React.JSX.Element {
  const {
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
  } = useTimelineData({
    isAuthenticated,
    userId,
    profile,
    isAdmin,
    selectedEventId,
    onRequireAuth,
    onOpenAccount,
  })

  const forecast = useForecast()
  const eventWeather = useEventWeather(selectedEventId, userId)
  const [now, setNow] = useState(() => new Date())
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<EventItem | null>(null)
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null)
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
      navigate('/')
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
    .filter((event) => canUserSeeEvent(event, now, userId, isAdmin, event.id === selectedEventId))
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
  const canEditEvent = (event: EventItem) => isAdmin || Boolean(userId && event.createdBy === userId)
  const editModal = editingEvent && (
    <CreateEventModal
      key={editingEvent.id}
      event={editingEvent}
      forecast={forecast}
      isOpen
      isAdmin={isAdmin}
      isSubmitting={editingEventId === editingEvent.id}
      error={loadError}
      onClose={() => { setEditingEvent(null); setLoadError(null) }}
      onSubmit={(input) => editEvent(editingEvent, input)}
    />
  )
  const idDate = selectedEventId ? dateFromEventId(selectedEventId) : null
  const selectedEvent = selectedEventId ? events.find((event) => event.id === selectedEventId) : undefined
  const selectedDate = selectedEvent?.startsAt ?? idDate
  const previousSunday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  previousSunday.setDate(previousSunday.getDate() - (previousSunday.getDay() || 7))
  const momentIsTooOld = idDate !== null && selectedDate !== null &&
    new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate()) < previousSunday

  if (momentIsTooOld && (eventsInitialized || selectedEvent)) {
    return (
      <section className="mx-auto max-w-3xl rounded-lg border border-zinc-800 bg-zinc-900 p-6 text-center">
        <h1 className="text-xl font-bold text-white">Dit speelmoment is niet meer beschikbaar</h1>
        <p className="mt-2 text-zinc-400">Sorry, dit speelmoment is te lang geleden en de data is niet meer beschikbaar.</p>
        <a href="/" className="mt-5 inline-flex rounded-md bg-green-600 px-4 py-2 font-semibold text-white hover:bg-green-700">
          Naar de huidige speelmomenten
        </a>
      </section>
    )
  }

  if (tournamentView) {
    const tournamentEvent = events.find(
      (event) =>
        event.id === selectedEventId &&
        event.tag === 'Toernooi' &&
        !event.deletedAt &&
        canUserSeeEvent(event, now, userId, isAdmin, true)
    )
    return (
      <div className="mx-auto w-full min-w-0 max-w-3xl">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault()
            navigate('/')
          }}
          className="mb-2 inline-block text-sm text-zinc-400 hover:text-zinc-100"
        >
          ← Alle speelmomenten
        </a>
        {loadError && (
          <div role="alert" className="mb-3 text-sm text-red-300">
            {loadError}
          </div>
        )}
        {tournamentEvent ? (
          <TournamentPanel
            key={tournamentEvent.id}
            event={tournamentEvent}
            now={now}
            userId={userId}
            isAdmin={isAdmin}
            onRegister={() => void toggleRegistration(tournamentEvent.id)}
          />
        ) : (
          !loadError && (
            <p className="text-sm text-zinc-400">
              {eventsInitialized ? 'Dit toernooi is niet gevonden.' : 'Toernooi laden...'}
            </p>
          )
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl">
      <div className="mb-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <h1 className="text-2xl font-bold text-white sm:min-w-0 sm:flex-1 sm:text-3xl">
          {selectedEventId ? 'Speelmoment' : 'Aankomende Speelmomenten'}
        </h1>
        {!selectedEventId && (
          <Button type="button" onClick={() => setCreateModalOpen(true)} className="shrink-0 whitespace-nowrap bg-green-600 text-white hover:bg-green-700 sm:ml-auto">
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
        <div className="relative space-y-4 pl-7 sm:pl-10">
          <div className="absolute bottom-5 left-3 top-5 w-px bg-zinc-700 sm:left-4" aria-hidden="true" />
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
            const storedWeather = eventWeather.get(event.id)
            const snapshot = storedWeather
              && new Date(storedWeather.starts_at).getTime() === eventStart.getTime()
              && storedWeather.duration_minutes === event.durationMinutes ? storedWeather : undefined
            const weather = summarizeWeather(snapshot?.hourly ?? forecast, eventStart, event.durationMinutes, now)
            if (weather && snapshot) {
              weather.snapshotCapturedAt = snapshot.captured_at
              weather.snapshotForecastFetchedAt = snapshot.forecast_fetched_at
            }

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
                  className={`absolute -left-[22px] top-7 h-3 w-3 rounded-full border-2 border-zinc-950 sm:-left-[30px] ${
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
                  weather={weather}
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
                  copied={copiedEventId === event.id}
                  onShare={() => void shareEvent(event)}
                  canDeleteEvent={allowDelete}
                  isDeletingEvent={deletingEventId === event.id}
                  onDeleteEvent={allowDelete ? () => setPendingDeleteEvent(event) : undefined}
                  onEditEvent={canEditEvent(event) ? () => { setLoadError(null); setEditingEvent(event) } : undefined}
                  onToggleRegistration={() => void toggleRegistration(event.id)}
                  onUpdateCoffeeCart={(brings) => void updateCoffeeCartForRegistration(event.id, brings)}
                  onUpdatePieces={(hasPieces) => void updatePiecesForRegistration(event.id, hasPieces)}
                  onUpdateClock={(hasClock) => void updateClockForRegistration(event.id, hasClock)}
                  onUpdateBoard={(bringsBoard) => void updateBoardForRegistration(event.id, bringsBoard)}
                  onUpdateCartExtras={(extras) => void updateCartExtrasForRegistration(event.id, extras)}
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
        forecast={forecast}
        isAdmin={isAdmin}
        isSubmitting={creatingEvent}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={createEvent}
      />
      {editModal}
    </div>
  )
}