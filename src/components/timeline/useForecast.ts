import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { MINUTE_IN_MS, WEATHER_CACHE_TTL_MS } from './time'
import { FORECAST_CACHE_KEY } from './weather'
import type { ForecastHourly } from './types'

const CHECK_INTERVAL_MS = 5 * MINUTE_IN_MS

/** Reads the forecast from our database and has it refreshed once it is older than the TTL. */
export function useForecast(): ForecastHourly | null {
  const [forecast, setForecast] = useState<ForecastHourly | null>(null)

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let cancelled = false
    let fetchedAt = 0
    const isStale = (): boolean => Date.now() - fetchedAt >= WEATHER_CACHE_TTL_MS

    const readCache = async (): Promise<void> => {
      const { data, error } = await client
        .from('weather_forecast_cache')
        .select('payload,fetched_at')
        .eq('cache_key', FORECAST_CACHE_KEY)
        .maybeSingle()
      if (cancelled) return
      if (error) {
        console.error('Weersverwachting kon niet worden geladen:', error)
        return
      }
      if (!data) return
      fetchedAt = new Date(data.fetched_at).getTime()
      setForecast((data.payload as { hourly: ForecastHourly }).hourly)
    }

    const load = async (): Promise<void> => {
      if (!isStale()) return
      await readCache()
      if (cancelled || !isStale()) return
      const { error } = await client.functions.invoke('refresh-weather')
      if (error) console.error('Weersverwachting kon niet worden vernieuwd:', error)
      if (!cancelled) await readCache()
    }

    void load()
    const interval = window.setInterval(() => void load(), CHECK_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [])

  return forecast
}
