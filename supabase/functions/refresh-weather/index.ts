import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const FORECAST_CACHE_KEY = 'snelrewaard_knmi_15d'
const FORECAST_TTL_MS = 60 * 60 * 1000 // 1 uur
const LATITUDE = '52.1014876'
const LONGITUDE = '5.0246987'

type ForecastHourly = {
  time: string[]
  temperature_2m?: Array<number | null>
  apparent_temperature?: Array<number | null>
  precipitation_probability?: Array<number | null>
  precipitation?: Array<number | null>
  weather_code?: Array<number | null>
  wind_speed_10m?: Array<number | null>
  wind_gusts_10m?: Array<number | null>
  sunshine_duration?: Array<number | null>
}

type ForecastPayload = {
  hourly?: ForecastHourly
  error?: boolean
  reason?: string
}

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

const getAmsterdamToday = (): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

const pickByIndices = (
  series: Array<number | null> | undefined,
  indices: number[],
): Array<number | null> => indices.map((index) => series?.[index] ?? null)

const buildDayHourlyWeather = (hourly: ForecastHourly, date: string) => {
  const indices = hourly.time
    .map((timestamp, index) => (timestamp.startsWith(`${date}T`) ? index : -1))
    .filter((index) => index >= 0)

  if (!indices.length) return null

  return {
    source: 'open-meteo',
    model: 'knmi_seamless',
    latitude: Number(LATITUDE),
    longitude: Number(LONGITUDE),
    timezone: 'Europe/Amsterdam',
    date,
    hourly: {
      time: indices.map((index) => hourly.time[index]),
      temperature_2m: pickByIndices(hourly.temperature_2m, indices),
      apparent_temperature: pickByIndices(hourly.apparent_temperature, indices),
      precipitation_probability: pickByIndices(hourly.precipitation_probability, indices),
      precipitation: pickByIndices(hourly.precipitation, indices),
      weather_code: pickByIndices(hourly.weather_code, indices),
      wind_speed_10m: pickByIndices(hourly.wind_speed_10m, indices),
      wind_gusts_10m: pickByIndices(hourly.wind_gusts_10m, indices),
      sunshine_duration: pickByIndices(hourly.sunshine_duration, indices),
    },
  }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { events } = await request.json() as {
      events?: Array<{ id: string; date: string }>
    }
    if (!events?.length) {
      return new Response(JSON.stringify({ updated: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const today = getAmsterdamToday()
    const todayUtc = Date.parse(`${today}T00:00:00Z`)
    const forecastEnd = new Date(todayUtc + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

    const eventIds = events.map((event) => event.id)
    const { data: cachedRows, error: cacheError } = await supabase
      .from('weather_cache')
      .select('event_id,fetched_at')
      .in('event_id', eventIds)
    if (cacheError) throw cacheError

    const cachedById = new Map((cachedRows ?? []).map((row) => [row.event_id, row]))
    const freshCutoff = Date.now() - FORECAST_TTL_MS

    // Voorbije events blijven onaangeroerd in weather_cache.
    const eligibleEvents = events.filter((event) => event.date >= today && event.date <= forecastEnd)
    const outsideForecastWindow = events
      .filter((event) => event.date > forecastEnd)
      .map((event) => event.id)

    const toRefresh = eligibleEvents.filter((event) => {
      const cached = cachedById.get(event.id)
      return !cached || new Date(cached.fetched_at).getTime() < freshCutoff
    })

    if (!toRefresh.length) {
      return new Response(JSON.stringify({
        updated: 0,
        forecastFetch: 'skipped',
        outsideForecastWindow,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: forecastCache, error: forecastCacheError } = await supabase
      .from('weather_forecast_cache')
      .select('payload,fetched_at')
      .eq('cache_key', FORECAST_CACHE_KEY)
      .maybeSingle()
    if (forecastCacheError) throw forecastCacheError

    let forecastData = forecastCache?.payload as ForecastPayload | undefined
    const forecastIsFresh =
      forecastCache?.fetched_at &&
      new Date(forecastCache.fetched_at).getTime() >= freshCutoff

    let forecastFetchStatus: 'cached' | 'fetched' = 'cached'

    if (!forecastData?.hourly || !forecastIsFresh) {
      const params = new URLSearchParams({
        latitude: LATITUDE,
        longitude: LONGITUDE,
        daily: 'weather_code',
        hourly: [
          'temperature_2m',
          'apparent_temperature',
          'precipitation_probability',
          'precipitation',
          'weather_code',
          'wind_speed_10m',
          'wind_gusts_10m',
          'sunshine_duration',
        ].join(','),
        models: 'knmi_seamless',
        timezone: 'Europe/Amsterdam',
        forecast_days: '15',
      })
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`)
      forecastData = await response.json() as ForecastPayload
      if (forecastData.error || !forecastData.hourly) {
        throw new Error(forecastData.reason ?? 'Open-Meteo returned no hourly forecast data')
      }

      const fetchedAt = new Date().toISOString()
      const { error: forecastUpsertError } = await supabase
        .from('weather_forecast_cache')
        .upsert({
          cache_key: FORECAST_CACHE_KEY,
          payload: forecastData,
          fetched_at: fetchedAt,
        })
      if (forecastUpsertError) throw forecastUpsertError
      forecastFetchStatus = 'fetched'
    }

    const nowIso = new Date().toISOString()
    const rowsToUpsert = toRefresh
      .map((event) => {
        const weather = buildDayHourlyWeather(forecastData!.hourly!, event.date)
        if (!weather) return null
        return {
          event_id: event.id,
          event_date: event.date,
          weather,
          fetched_at: nowIso,
        }
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)

    if (rowsToUpsert.length) {
      const { error: upsertError } = await supabase.from('weather_cache').upsert(rowsToUpsert)
      if (upsertError) throw upsertError
    }

    return new Response(JSON.stringify({
      updated: rowsToUpsert.length,
      forecastFetch: forecastFetchStatus,
      outsideForecastWindow,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error(error)
    return new Response(JSON.stringify({ error: serializeError(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})