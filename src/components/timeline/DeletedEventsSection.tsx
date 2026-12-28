import { Button } from '@/components/ui/button'
import { formatTimeHM } from './timeWindow'
import type { EventItem } from './types'

interface DeletedEventsSectionProps {
  events: EventItem[]
  deletingEventId: string | null
  onRestoreEvent: (event: EventItem) => Promise<boolean>
}

export function DeletedEventsSection({
  events,
  deletingEventId,
  onRestoreEvent,
}: DeletedEventsSectionProps) {
  if (events.length === 0) return null

  return (
    <section className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">
        Verwijderde speelmomenten ({events.length})
      </h2>
      <div className="space-y-2">
        {events.map((event) => {
          const isBusy = deletingEventId === event.id
          return (
            <div
              key={event.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-zinc-200">{event.title}</div>
                <div className="text-xs text-zinc-500">
                  {event.startsAt.toLocaleDateString('nl-NL', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'long',
                  })}{' '}
                  · {formatTimeHM(event.startsAt)}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => void onRestoreEvent(event)}
              >
                {isBusy ? 'Herstellen...' : 'Herstellen'}
              </Button>
            </div>
          )
        })}
      </div>
    </section>
  )
}