import { useEffect } from 'react'
import { Button } from '@ui/button'

interface ConfirmDeleteModalProps {
  isOpen: boolean
  eventTitle: string | null
  hasOtherParticipants: boolean
  isSubmitting: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDeleteModal({
  isOpen,
  eventTitle,
  hasOtherParticipants,
  isSubmitting,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, isSubmitting, onCancel])

  if (!isOpen || !eventTitle) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-event-title"
      onClick={() => {
        if (!isSubmitting) onCancel()
      }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-event-title" className="text-lg font-semibold text-white">
          Speelmoment verwijderen?
        </h2>
        <p className="mt-2 text-sm text-zinc-300">
          {hasOtherParticipants
            ? `Er zijn al andere deelnemers ingeschreven voor “${eventTitle}”. Weet je zeker dat je dit speelmoment wilt archiveren?`
            : `Weet je zeker dat je “${eventTitle}” wilt verwijderen? Zolang het niet verlopen is kun je het nog herstellen.`}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onCancel}
            className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
          >
            Annuleren
          </Button>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="bg-red-600 text-white hover:bg-red-700"
          >
            {isSubmitting ? 'Verwijderen...' : 'Ja, verwijderen'}
          </Button>
        </div>
      </div>
    </div>
  )
}