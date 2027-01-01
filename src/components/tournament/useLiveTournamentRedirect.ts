import { useEffect } from 'react'
import { navigate, tournamentPath } from '@/lib/navigate'
import { supabase } from '@/lib/supabase'

// Tournaments that were never finished must not keep redirecting.
const MAX_LIVE_AGE_MS = 24 * 60 * 60 * 1000

interface LiveRow {
  tournaments: { event_id: string; events: { starts_at: string } }
}

/** Sends a player who is taking part in a running tournament straight to the tournament page. */
export function useLiveTournamentRedirect(userId: string | null): void {
  useEffect(() => {
    if (!supabase || !userId) return
    let cancelled = false

    void supabase
      .from('tournament_participants')
      .select('tournaments!inner(event_id,status,events!inner(starts_at))')
      .eq('user_id', userId)
      .eq('tournaments.status', 'started')
      .then(({ data }) => {
        if (cancelled) return
        const live = ((data ?? []) as unknown as LiveRow[]).find(
          (row) => Date.now() - new Date(row.tournaments.events.starts_at).getTime() < MAX_LIVE_AGE_MS
        )
        if (!live) return

        const eventId = live.tournaments.event_id
        const path = window.location.pathname.replace(/\/$/, '')
        // Links to other events keep working.
        const ownEventPaths = ['', `/evenement/${encodeURIComponent(eventId)}`, `/moment/${encodeURIComponent(eventId)}`]
        if (ownEventPaths.includes(path)) navigate(tournamentPath(eventId), { replace: true })
      })

    return () => {
      cancelled = true
    }
  }, [userId])
}
