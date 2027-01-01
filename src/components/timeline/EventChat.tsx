import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { Button } from '@ui/button'
import { getChatTimestamp, getInitials } from './timeWindow'
import type { ChatMessage, PlayerRating } from './types'

const presetMessages = [
  'Ik ben er vandaag bij!',
  'Ik ben er binnen 10 minuten...',
  'Ik kom vandaag wat later...',
  'Ik kom helaas niet meer.',
]

interface EventChatProps {
  eventId: string
  eventTitle?: string
  isOpen: boolean
  onClose: () => void
  userId: string | null
  isAuthenticated: boolean
  messages: ChatMessage[]
  chatNames: Record<string, string>
  chatRatings: Record<string, PlayerRating>
  selectedMessage: string
  allowWithdrawal: boolean
  isSending: boolean
  cooldownSeconds: number
  onSelectMessage: (message: string) => void
  onSend: () => void
}

export function EventChat({
  eventId,
  eventTitle,
  isOpen,
  onClose,
  userId,
  isAuthenticated,
  messages,
  chatNames,
  chatRatings,
  selectedMessage,
  allowWithdrawal,
  isSending,
  cooldownSeconds,
  onSelectMessage,
  onSend,
}: EventChatProps): React.JSX.Element | null {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  const visibleMessages = messages.filter(
    (m) => m.event_id === eventId && m.message !== 'Ik kom niet meer...'
  )

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [isOpen, visibleMessages.length])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }

    const handleMouseDown = (event: MouseEvent): void => {
      if (!panelRef.current?.contains(event.target as Node | null)) {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleMouseDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleMouseDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={eventTitle ? `Chat voor ${eventTitle}` : 'Chat voor dit speelmoment'}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-3 top-12 z-[180] flex max-h-[360px] w-[calc(100%-1.5rem)] max-w-sm flex-col rounded-xl border border-zinc-700 bg-zinc-950/95 shadow-2xl backdrop-blur-sm sm:right-4 sm:top-14 sm:w-[24rem]"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-zinc-100">
            Chat{eventTitle ? ` · ${eventTitle}` : ''}
          </h3>
          <p className="text-[11px] text-zinc-400">
            {visibleMessages.length} {visibleMessages.length === 1 ? 'bericht' : 'berichten'}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Chat sluiten"
          onClick={onClose}
          className="h-7 w-7 text-zinc-400 hover:bg-zinc-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-3.5 py-3">
        {visibleMessages.map((message) => {
          const rating = message.user_id ? chatRatings[message.user_id] : undefined
          return (
            <div key={message.id} className="flex items-start gap-2 text-sm text-zinc-300">
              <span className="shrink-0 pt-0.5 text-xs text-zinc-500">
                {getChatTimestamp(message.created_at)}
              </span>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-[9px] font-bold text-white">
                {getInitials(chatNames[message.user_id ?? ''] ?? 'Speler')}
              </span>
              <p className="min-w-0 break-words">
                <span className="font-medium text-zinc-100">
                  {chatNames[message.user_id ?? ''] ?? 'Speler'}
                </span>
                {rating != null && (
                  <span className="ml-1 text-[11px] text-zinc-500">({String(rating)})</span>
                )}
                {message.user_id === userId && (
                  <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-black">
                    Jij
                  </span>
                )}
                : {message.message}
              </p>
            </div>
          )
        })}
        {visibleMessages.length === 0 && (
          <p className="py-6 text-center text-sm text-zinc-500">Nog geen berichten.</p>
        )}
      </div>

      {isAuthenticated && (
        <div className="border-t border-zinc-800 bg-zinc-900/80 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMessage}
              disabled={cooldownSeconds > 0 || isSending}
              onChange={(e) => onSelectMessage(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
            >
              <option value="">Kies een bericht...</option>
              {presetMessages.map((m) => (
                <option key={m} value={m} disabled={!allowWithdrawal && m === 'Ik kom helaas niet meer.'}>
                  {m}
                </option>
              ))}
            </select>
            <Button
              type="button"
              onClick={onSend}
              disabled={!selectedMessage || cooldownSeconds > 0 || isSending || (!allowWithdrawal && selectedMessage === 'Ik kom helaas niet meer.')}
              className="bg-green-700 hover:bg-green-600"
            >
              Versturen
            </Button>
          </div>
          {cooldownSeconds > 0 && (
            <p className="mt-1.5 text-xs text-zinc-400">
              Wachten: {Math.floor(cooldownSeconds / 60)}:{String(cooldownSeconds % 60).padStart(2, '0')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}