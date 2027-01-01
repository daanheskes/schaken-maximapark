import React, { useEffect, useRef, useState } from 'react'
import { MessagesCircle, MoreVertical, Pencil, Share2, Trash2, Trophy } from 'lucide-react'
import { navigate, tournamentPath } from '@/lib/navigate'
import { showExtraBoardOption } from '@/lib/tournament/boards'
import { Badge } from '@ui/badge'
import { Button } from '@ui/button'
import { Card, CardContent, CardHeader } from '@ui/card'
import { Switch } from '@ui/switch'
import { AdminPanel } from './AdminPanel'
import { EventChat } from './EventChat'
import { ParticipantsSummary } from './ParticipantsSummary'
import { WeatherPopover } from './WeatherPopover'
import { CHAT_COOLDOWN_MS } from './time'
import {
  formatTimeHM,
  getCountdownLabel,
  getEventEnd,
  getEventStart,
  isChatOpen,
  isPublicThresholdMet,
  isRegistrationClosed,
  isTournamentWithdrawalClosed,
} from './timeWindow'
import type {
  ChatMessage,
  EventItem,
  Participant,
  PlayerRating,
  WeatherSummary,
} from './types'

const CART_EXTRA_LABELS: Record<string, string> = { thee: 'Thee', warme_choco: 'Warme choco' }

interface EventCardProps {
  event: EventItem
  now: Date
  userId: string | null
  isAuthenticated: boolean
  isAdmin: boolean
  isNextUpcoming: boolean
  weather: WeatherSummary | null | undefined
  weatherOpen: boolean
  weatherVisible: boolean
  onToggleWeatherOpen: () => void
  onCloseWeather?: () => void
  onWeatherHoverChange: (hovered: boolean) => void
  onWeatherFocusChange: (focused: boolean) => void
  detailsOpen: boolean
  onToggleDetails: () => void
  onCloseDetails?: () => void
  chatExpanded: boolean
  onToggleChatExpanded: () => void
  chatMessages: ChatMessage[]
  chatNames: Record<string, string>
  chatRatings: Record<string, PlayerRating>
  chatSelectedMessage: string
  chatSending: boolean
  chatCooldownUntil: number
  onSelectChatMessage: (message: string) => void
  onSendChatMessage: () => void
  copied: boolean
  onShare: () => void
  canDeleteEvent?: boolean
  isDeletingEvent?: boolean
  onDeleteEvent?: () => void
  onEditEvent?: () => void
  onToggleRegistration: () => void
  onUpdateCoffeeCart: (bringsCoffeeCart: boolean) => void
  onUpdatePieces: (hasPieces: boolean) => void
  onUpdateClock: (hasClock: boolean) => void
  onUpdateBoard: (bringsBoard: boolean) => void
  onUpdateCartExtras: (extras: string[]) => void
  adminOpen: boolean
  onToggleAdminOpen: () => void
  adminBusyUserId: string | null
  manualCountValue: string
  isSavingManualCount: boolean
  onManualCountChange: (value: string) => void
  onSaveManualCount: () => void
  onSetAttended: (targetUserId: string, attended: boolean) => void
  onKickParticipant: (participant: Participant) => void
  onBanParticipant: (participant: Participant) => void
}

export function EventCard({
  event,
  now,
  userId,
  isAuthenticated,
  isAdmin,
  isNextUpcoming,
  weather,
  weatherOpen,
  weatherVisible,
  onToggleWeatherOpen,
  onCloseWeather,
  onWeatherHoverChange,
  onWeatherFocusChange,
  detailsOpen,
  onToggleDetails,
  onCloseDetails,
  chatExpanded,
  onToggleChatExpanded,
  chatMessages,
  chatNames,
  chatRatings,
  chatSelectedMessage,
  chatSending,
  chatCooldownUntil,
  onSelectChatMessage,
  onSendChatMessage,
  copied,
  onShare,
  canDeleteEvent,
  isDeletingEvent = false,
  onDeleteEvent,
  onEditEvent,
  onToggleRegistration,
  onUpdateCoffeeCart,
  onUpdatePieces,
  onUpdateClock,
  onUpdateBoard,
  onUpdateCartExtras,
  adminOpen,
  onToggleAdminOpen,
  adminBusyUserId,
  manualCountValue,
  isSavingManualCount,
  onManualCountChange,
  onSaveManualCount,
  onSetAttended,
  onKickParticipant,
  onBanParticipant,
}: EventCardProps): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const eventStart = getEventStart(event)
  const eventEnd = getEventEnd(event)
  const startLabel = formatTimeHM(eventStart)
  const endLabel = formatTimeHM(eventEnd)
  const isPastEvent = eventEnd.getTime() < now.getTime()
  const isPlayingNow = now.getTime() >= eventStart.getTime() && now.getTime() <= eventEnd.getTime()
  const registrationClosed = isRegistrationClosed(event, now)
  const withdrawalClosed = isTournamentWithdrawalClosed(event)

  const currentParticipant = event.participants.find((p) => p.id === userId)
  const isEventParticipant = Boolean(currentParticipant)
  const isBarista = currentParticipant?.role === 'barista'
  const hasCoffeeCart = event.participants.some((p) => p.bringsCoffeeCart)
  const chatAvailable = isEventParticipant && isChatOpen(event, now)

  const attendedPlayerCount = event.participants.filter((p) => p.role === 'player' && p.attended).length
  const displayedPlayerCount =
    event.manualPlayerCount != null ? event.manualPlayerCount : attendedPlayerCount > 0 ? attendedPlayerCount : null

  const ownLatestChat = chatMessages
    .filter((m) => m.event_id === event.id && m.user_id === userId && m.kind === 'preset')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const cooldownUntil = Math.max(
    chatCooldownUntil,
    ownLatestChat ? new Date(ownLatestChat.created_at).getTime() + CHAT_COOLDOWN_MS : 0
  )
  const cooldownSeconds = Math.min(600, Math.max(0, Math.ceil((cooldownUntil - now.getTime()) / 1000)))
  const publicPending = event.visibility === 'public' && !isPublicThresholdMet(event, now)
  const hiddenForRegularPlayer = event.visibility === 'private' || publicPending
  const showAdminOnlyOutline = isAdmin && hiddenForRegularPlayer
  const canDelete = canDeleteEvent ?? (isAdmin || (Boolean(userId) && event.createdBy === userId))

  const isTournament = event.tag === 'Toernooi'
  const cartOfferings = event.cartOfferings ?? []

  const coffeeSwitchId = `coffee-${event.id}`
  const piecesSwitchId = `pieces-${event.id}`
  const clockSwitchId = `clock-${event.id}`
  const boardSwitchId = `board-${event.id}`

  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const handleCloseWeather = () => {
    onWeatherHoverChange(false)
    onWeatherFocusChange(false)
    if (onCloseWeather) {
      onCloseWeather()
    } else if (weatherOpen) {
      onToggleWeatherOpen()
    }
  }

  const handleCloseDetails = () => {
    if (onCloseDetails) {
      onCloseDetails()
    } else if (detailsOpen) {
      onToggleDetails()
    }
  }

  return (
    <Card
      id={`event-${event.id}`}
      className={`relative bg-zinc-900 ${
        showAdminOnlyOutline
          ? 'border-2 border-purple-500/80 ring-1 ring-purple-500/30'
          : 'border-zinc-800'
      }`}
    >
      <CardHeader
        className={`relative p-4 pb-3 sm:p-6 sm:pb-3 ${
          chatAvailable && (onEditEvent || (canDelete && onDeleteEvent))
            ? 'sm:pr-44'
            : chatAvailable || onEditEvent || (canDelete && onDeleteEvent)
              ? 'sm:pr-28'
              : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <WeatherPopover
            eventId={event.id}
            startLabel={startLabel}
            endLabel={endLabel}
            weather={weather}
            isOpen={weatherOpen}
            isVisible={weatherVisible}
            onToggleOpen={onToggleWeatherOpen}
            onClose={handleCloseWeather}
            onHoverChange={onWeatherHoverChange}
            onFocusChange={onWeatherFocusChange}
          />
          <div>
            <h2 className="text-base sm:text-xl font-semibold text-white">
              {eventStart.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' })} - {startLabel}
            </h2>
            {event.title}
          </div>
        </div>

        <div className="relative order-2 flex w-full items-center gap-2 sm:absolute sm:right-6 sm:top-3 sm:order-none sm:w-auto">
          {chatAvailable && (
            <Button
              type="button"
              variant="outline"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onToggleChatExpanded}
              className="gap-1.5"
            >
              <span>Chat</span>
              <MessagesCircle className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}

          {(onEditEvent || (canDelete && onDeleteEvent)) && (
            <div ref={menuRef} className="relative ml-auto">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Meer acties"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={isDeletingEvent}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-1.5 w-44 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shadow-xl"
                >
                  {onEditEvent && (
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onEditEvent() }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-zinc-200 hover:bg-zinc-800">
                      <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Wijzigen
                    </button>
                  )}
                  {canDelete && onDeleteEvent && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isDeletingEvent}
                    onClick={() => {
                      setMenuOpen(false)
                      onDeleteEvent()
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-red-400 transition hover:bg-red-950/70 hover:text-red-300 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{isDeletingEvent ? 'Verwijderen...' : 'Verwijderen'}</span>
                  </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-zinc-700 text-zinc-300">{event.tag}</Badge>
          {showAdminOnlyOutline && (
            <Badge variant="outline" className="border-purple-500/70 bg-purple-950/60 text-purple-200">
              Zichtbaar omdat je beheerder bent
            </Badge>
          )}
          {hasCoffeeCart && (
            <Badge variant="outline" className="border-amber-600/50 bg-amber-950/60 text-amber-300">
              ☕ Koffiekar aanwezig
              {cartOfferings.length > 0 &&
                ` · ook ${cartOfferings.map((key) => CART_EXTRA_LABELS[key]?.toLowerCase() ?? key).join(' en ')}`}
            </Badge>
          )}
          {event.visibility === 'private' && (
            <Badge variant="outline" className="border-amber-700 text-amber-300">Besloten</Badge>
          )}
          {publicPending && (
            <Badge variant="outline" className="border-sky-700 text-sky-300">
              Wacht op ≥4 spelers & ≥6u voor openbaar
            </Badge>
          )}
          {isPastEvent && !isPlayingNow && <Badge variant="outline">Afgelopen</Badge>}
          {isNextUpcoming && <Badge className="bg-green-950/70 text-green-300">{getCountdownLabel(event, now)}</Badge>}
          {isPlayingNow && (
            <Badge className="bg-green-950/70 text-green-300">
              Nu aan het schaken{displayedPlayerCount != null ? ` · ${displayedPlayerCount} spelers` : ''}
            </Badge>
          )}
        </div>

        <ParticipantsSummary
          eventId={event.id}
          participants={event.participants}
          isPastEvent={isPastEvent}
          isOpen={detailsOpen}
          onToggleOpen={onToggleDetails}
          onClose={handleCloseDetails}
        />

        {(isEventParticipant || !registrationClosed || isAdmin || canDelete || isTournament) && (
          <div className="mt-4 flex flex-col items-start gap-3">
            {isEventParticipant && currentParticipant && (
              <div className="flex flex-col items-start gap-2.5" role="group" aria-label="Materialen en voorzieningen">
                {currentParticipant.isBaristaEligible && (
                  <div className="flex items-center gap-2.5 text-sm text-zinc-300">
                    <Switch
                      id={coffeeSwitchId}
                      checked={currentParticipant.bringsCoffeeCart}
                      onCheckedChange={onUpdateCoffeeCart}
                      aria-labelledby={`${coffeeSwitchId}-label`}
                    />
                    <label
                      id={`${coffeeSwitchId}-label`}
                      htmlFor={coffeeSwitchId}
                      className="cursor-pointer select-none"
                    >
                      Ik kom met de koffiekar
                    </label>
                  </div>
                )}

                {currentParticipant.bringsCoffeeCart && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-400" role="group" aria-label="Extra aanbod naast koffie">
                    <span>Ook mee:</span>
                    {Object.entries(CART_EXTRA_LABELS).map(([key, label]) => {
                      const selected = currentParticipant.cartExtras.includes(key)
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            onUpdateCartExtras(
                              selected
                                ? currentParticipant.cartExtras.filter((extra) => extra !== key)
                                : [...currentParticipant.cartExtras, key]
                            )
                          }
                          className={`rounded-full border px-3 py-1 text-xs ${
                            selected
                              ? 'border-amber-500 bg-amber-950 text-amber-200'
                              : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                )}

                {!isBarista && (
                  <>
                    <div className="flex items-center gap-2.5 text-sm text-zinc-300">
                      <Switch
                        id={piecesSwitchId}
                        checked={currentParticipant.hasPieces}
                        onCheckedChange={onUpdatePieces}
                        aria-labelledby={`${piecesSwitchId}-label`}
                      />
                      <label
                        id={`${piecesSwitchId}-label`}
                        htmlFor={piecesSwitchId}
                        className="cursor-pointer select-none"
                      >
                        Ik neem schaakstukken mee
                      </label>
                    </div>
                    {isTournament && showExtraBoardOption(event.participants.filter((p) => p.role === 'player').length) && (
                      <div className="flex items-center gap-2.5 text-sm text-zinc-300">
                        <Switch
                          id={boardSwitchId}
                          checked={currentParticipant.bringsBoard}
                          onCheckedChange={onUpdateBoard}
                          aria-labelledby={`${boardSwitchId}-label`}
                        />
                        <label
                          id={`${boardSwitchId}-label`}
                          htmlFor={boardSwitchId}
                          className="cursor-pointer select-none"
                        >
                          Ik neem een schaakbord mee
                        </label>
                      </div>
                    )}
                    <div className="flex items-center gap-2.5 text-sm text-zinc-300">
                      <Switch
                        id={clockSwitchId}
                        checked={currentParticipant.hasClock}
                        onCheckedChange={onUpdateClock}
                        aria-labelledby={`${clockSwitchId}-label`}
                      />
                      <label
                        id={`${clockSwitchId}-label`}
                        htmlFor={clockSwitchId}
                        className="cursor-pointer select-none"
                      >
                        Ik neem een schaakklok mee
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {isTournament && (
                <Button
                  type="button"
                  onClick={() => navigate(tournamentPath(event.id))}
                  className="gap-2 bg-violet-600 text-white hover:bg-violet-700"
                >
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  Naar toernooi
                </Button>
              )}
              {((isEventParticipant && !withdrawalClosed) || (!isEventParticipant && !registrationClosed)) && (
                <Button
                  type="button"
                  onClick={onToggleRegistration}
                  className={
                    isEventParticipant
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-green-600 hover:bg-green-700 text-white'
                  }
                >
                  {isEventParticipant ? 'Uitschrijven' : 'Inschrijven'}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={onShare} className="gap-2">
                {copied ? 'Gekopieerd' : 'Delen'}
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {chatAvailable && (
          <EventChat
            eventId={event.id}
            eventTitle={event.title}
            isOpen={chatExpanded}
            onClose={onToggleChatExpanded}
            userId={userId}
            isAuthenticated={isAuthenticated}
            messages={chatMessages}
            chatNames={chatNames}
            chatRatings={chatRatings}
            selectedMessage={chatSelectedMessage}
            isSending={chatSending}
            cooldownSeconds={cooldownSeconds}
            onSelectMessage={onSelectChatMessage}
            onSend={onSendChatMessage}
          />
        )}

        {isAdmin && (
          <AdminPanel
            participants={event.participants}
            isOpen={adminOpen}
            manualCountValue={manualCountValue}
            isSavingCount={isSavingManualCount}
            busyUserId={adminBusyUserId}
            onToggleOpen={onToggleAdminOpen}
            onManualCountChange={onManualCountChange}
            onSaveManualCount={onSaveManualCount}
            onSetAttended={onSetAttended}
            onKick={onKickParticipant}
            onBan={onBanParticipant}
          />
        )}
      </CardContent>
    </Card>
  )
}