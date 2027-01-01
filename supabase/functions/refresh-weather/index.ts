import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { eventForecast, type HourlyForecast } from './snapshot.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Keep in sync with src/components/timeline/weather.ts.
const FORECAST_CACHE_KEY = 'maximapark_knmi_15d'
const FORECAST_TTL_MS = 60 * 60 * 1000 // 1 uur
const LATITUDE = '52.095738666362806'
const LONGITUDE = '5.023266384239185'

const HOURLY_VARIABLES = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation_probability',
  'precipitation',
  'weather_code',
  'wind_speed_10m',
  'wind_gusts_10m',
]

const respond = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const serializeError = (error: unknown): unknown => {
  if (error instanceof Error) return { message: error.message, name: error.name }
  if (error && typeof error === 'object') {
    const value = error as Record<string, unknown>
    return {
      message: value.message ?? value.error ?? value.details ?? String(error),
      code: value.code,
      details: value.details,
      hint: value.hint,
    }
  }
  return { message: String(error) }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    const { data: cached, error: cacheError } = await supabase
      .from('weather_forecast_cache')
      .select('payload,fetched_at')
      .eq('cache_key', FORECAST_CACHE_KEY)
      .maybeSingle()
    if (cacheError) throw cacheError

    let payload: { hourly: HourlyForecast; error?: boolean; reason?: string }
    let fetchedAt: string
    const cacheIsFresh = cached && Date.now() - new Date(cached.fetched_at).getTime() < FORECAST_TTL_MS
    if (cacheIsFresh) {
      payload = cached.payload
      fetchedAt = cached.fetched_at
    } else {
      const params = new URLSearchParams({
        latitude: LATITUDE,
        longitude: LONGITUDE,
        hourly: HOURLY_VARIABLES.join(','),
        models: 'knmi_seamless',
        timezone: 'Europe/Amsterdam',
        timeformat: 'unixtime',
        forecast_days: '15',
        // The timeline still shows last week's events.
        past_days: '7',
      })
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`)
      payload = await response.json()
      if (payload.error || !payload.hourly) {
        throw new Error(payload.reason ?? 'Open-Meteo returned no hourly forecast data')
      }

      fetchedAt = new Date().toISOString()
      const { error: upsertError } = await supabase
        .from('weather_forecast_cache')
        .upsert({ cache_key: FORECAST_CACHE_KEY, payload, fetched_at: fetchedAt })
      if (upsertError) throw upsertError
    }

    const now = new Date()
    const { data: events, error: eventsError } = await supabase
      .from('events')
      .select('id,starts_at,duration_minutes')
      .lte('starts_at', now.toISOString())
      .gte('starts_at', new Date(now.getTime() - FORECAST_TTL_MS).toISOString())
      .eq('is_archived', false)
      .is('deleted_at', null)
    if (eventsError) throw eventsError

    const uncoveredEvents: string[] = []
    const snapshots = events.flatMap((event) => {
      const hourly = eventForecast(payload.hourly, event.starts_at, event.duration_minutes)
      if (!hourly) {
        uncoveredEvents.push(event.id)
        return []
      }
      return [{
        event_id: event.id,
        starts_at: event.starts_at,
        duration_minutes: event.duration_minutes,
        hourly,
        forecast_fetched_at: fetchedAt,
        captured_at: now.toISOString(),
      }]
    })
    if (snapshots.length) {
      const { error: snapshotError } = await supabase
        .from('event_weather_snapshots')
        .upsert(snapshots, { onConflict: 'event_id,starts_at,duration_minutes', ignoreDuplicates: true })
      if (snapshotError) throw snapshotError
    }
    if (uncoveredEvents.length) {
      console.error('Forecast does not cover events:', uncoveredEvents)
      throw new Error('Forecast does not cover all events')
    }

    return respond({ status: cacheIsFresh ? 'cached' : 'fetched', fetchedAt })
  } catch (error) {
    console.error(error)
    return respond({ error: serializeError(error) }, 500)
  }
})
