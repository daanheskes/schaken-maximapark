import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { EVENTS_LOOKBACK_MS, MINUTE_IN_MS } from './time'
import type { ForecastHourly } from './types'

export interface EventWeatherSnapshot {
  starts_at: string
  duration_minutes: number
  hourly: ForecastHourly
  forecast_fetched_at: string
  captured_at: string
}

export function useEventWeather(selectedEventId: string | null, userId: string | null): Map<string, EventWeatherSnapshot> {
  const [snapshots, setSnapshots] = useState<Map<string, EventWeatherSnapshot>>(new Map())

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let cancelled = false
    setSnapshots(new Map())

    const load = async (): Promise<void> => {
      const { data, error } = await client.rpc('get_event_weather', {
        p_selected_event_id: selectedEventId,
        p_lookback_cutoff: new Date(Date.now() - EVENTS_LOOKBACK_MS).toISOString(),
      })
      if (cancelled) return
      if (error) {
        console.error('Opgeslagen weergegevens konden niet worden geladen:', error)
        return
      }
      const rows = data as Array<EventWeatherSnapshot & { event_id: string }>
      setSnapshots(new Map(rows.map((row) => [row.event_id, row])))
    }

    void load()
    const interval = window.setInterval(() => void load(), MINUTE_IN_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [selectedEventId, userId])

  return snapshots
}
