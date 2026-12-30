import React, { useEffect, useRef, useState } from 'react'
import { Badge } from '@ui/badge'
import { MAX_CONCURRENT_TOURNAMENT_PLAYERS } from './time'
import { normalizeRating } from './timeWindow'
import type { Participant, PlayerRating } from './types'

interface ParticipantsSummaryProps {
  eventId: string
  participants: Participant[]
  isPastEvent: boolean
  isOpen: boolean
  onToggleOpen: () => void
  onClose?: () => void
}

const ratingChipClasses: Record<PlayerRating, string> = {
  Beginner: 'border-green-500/50 bg-green-950/60 text-green-300',
  Gevorderd: 'border-orange-500/50 bg-orange-950/60 text-orange-300',
  Expert: 'border-red-500/50 bg-red-950/60 text-red-300',
}

export function ParticipantsSummary({
  eventId,
  participants,
  isPastEvent,
  isOpen,
  onToggleOpen,
  onClose,
}: ParticipantsSummaryProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isHovered, setIsHovered] = useState(false)

  useEffect(() => {
    if (!isOpen) return

    const closePanel = () => {
      setIsHovered(false)
      if (onClose) {
        onClose()
      } else {
        onToggleOpen()
      }
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        closePanel()
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePanel()
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose, onToggleOpen])

  if (participants.length === 0) {
    return (
      <Badge variant="outline" className="mb-3 text-zinc-500 border-zinc-700 bg-transparent px-3 py-1 text-sm">
        {isPastEvent ? 'Geen inschrijvingen' : 'Nog geen inschrijvingen'}
      </Badge>
    )
  }

  const players = participants.filter((p) => p.role === 'player')
  const waitingCount = Math.max(0, players.length - MAX_CONCURRENT_TOURNAMENT_PLAYERS)
  const groups: PlayerRating[] = ['Beginner', 'Gevorderd', 'Expert']

  const chessSets = players.filter((p) => p.hasPieces).length
  const chessCapacity = chessSets * 2
  const chessClocks = players.filter((p) => p.hasClock).length
  const hasEnoughChessPieces = chessCapacity >= players.length
  const missingChessSets = Math.ceil(Math.max(0, players.length - chessCapacity) / 2)

  const setLabel = `${chessSets} ${chessSets === 1 ? 'set' : 'sets'}`
  const clockLabel = `${chessClocks} ${chessClocks === 1 ? 'klok' : 'klokken'}`
  const missingSetLabel = `${missingChessSets} ${missingChessSets === 1 ? 'set' : 'sets'}`

  const isVisible = isOpen || isHovered

  return (
    <div
      ref={containerRef}
      className="relative mb-3 w-fit"
      data-participant-details
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (isOpen) {
            setIsHovered(false)
          }
          onToggleOpen()
        }}
        aria-expanded={isOpen}
        aria-controls={`details-${eventId}`}
        className="flex flex-col items-start text-left"
      >
        <div className="flex flex-wrap items-center gap-1">
          {groups.map((rating) => {
            const ratedPlayers = players.filter((p) => normalizeRating(p.rating) === rating)
            if (ratedPlayers.length === 0) return null
            return (
              <div key={rating} className="flex items-center -space-x-2">
                {ratedPlayers.slice(0, 4).map((p) => (
                  <span
                    key={p.id}
                    title={p.name}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-semibold ${
                      rating === 'Beginner'
                        ? 'border-green-700 bg-green-500 text-green-950'
                        : rating === 'Gevorderd'
                          ? 'border-orange-700 bg-orange-500 text-orange-950'
                          : 'border-red-700 bg-red-500 text-red-950'
                    }`}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                ))}
              </div>
            )
          })}
        </div>
        <span className="mt-1 text-sm font-medium text-zinc-300">
          {players.length} {players.length === 1 ? 'speler' : 'spelers'} ingeschreven
          {waitingCount > 0 ? ` · ${waitingCount} wacht op tafel` : ''}
        </span>
      </button>

      <div
        id={`details-${eventId}`}
        className={`absolute left-0 top-full z-30 mt-2 w-max max-w-[min(42rem,calc(100vw-3rem))] rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl transition-opacity ${
          isVisible ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'
        }`}
      >
        <div
          className={`mb-3 rounded-md border px-2.5 py-1 text-xs ${
            hasEnoughChessPieces
              ? 'border-green-500/50 bg-green-950/60 text-green-300'
              : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
          }`}
        >
          {hasEnoughChessPieces ? 'Voldoende schaakstukken' : `Nog ${missingSetLabel} nodig`} · {setLabel} · {clockLabel}
        </div>
        <div className="flex flex-wrap gap-3">
          {groups.map((rating) => {
            const list = players.filter((p) => normalizeRating(p.rating) === rating)
            if (list.length === 0) return null
            return (
              <div key={rating} className="space-y-1">
                <div className="text-xs font-semibold uppercase text-zinc-400">{rating}</div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((p) => (
                    <span key={p.id} className={`rounded-md border px-2 py-1 text-xs ${ratingChipClasses[rating]}`}>
                      {p.name}{p.hasPieces ? '♟' : ''}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}