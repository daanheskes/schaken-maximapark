import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const average = (values: number[]): number | undefined =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined

const mostCommon = (values: number[]): number | undefined => {
  const counts = new Map<number, number>()
  values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1))
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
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
    const eventIds = events.map((event) => event.id)
    const { data: cachedRows, error: cacheError } = await supabase
      .from('weather_cache')
      .select('event_id,fetched_at')
      .in('event_id', eventIds)
    if (cacheError) throw cacheError

    const today = (() => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Amsterdam',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date())
      const value = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? ''
      return `${value('year')}-${value('month')}-${value('day')}`
    })()
    const cachedById = new Map((cachedRows ?? []).map((row) => [row.event_id, row]))
    const freshCutoff = Date.now() - 2 * 60 * 60 * 1000
    const toRefresh = events.filter((event) => {
      if (event.date < today) return !cachedById.has(event.id)
      const cached = cachedById.get(event.id)
      return !cached || new Date(cached.fetched_at).getTime() < freshCutoff
    })
    if (!toRefresh.length) {
      return new Response(JSON.stringify({ updated: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const pastEvents = toRefresh.filter((event) => event.date < today)
    const todayUtc = Date.parse(`${today}T00:00:00Z`)
    const forecastEnd = new Date(todayUtc + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const futureEvents = toRefresh.filter((event) => event.date >= today && event.date <= forecastEnd)
    const outsideForecastWindow = toRefresh.filter((event) => event.date > forecastEnd)

    const fetchRange = async (rangeEvents: Array<{ id: string; date: string }>, endpoint: string, past: boolean) => {
      if (!rangeEvents.length) return
      const dates = rangeEvents.map((event) => event.date).sort()
      const start = dates[0]
      const end = dates[dates.length - 1]
      const params = new URLSearchParams({
        latitude: '52.1014876',
        longitude: '5.0246987',
        start_date: start,
        end_date: end,
        hourly: past
          ? 'temperature_2m,precipitation,rain,weather_code'
          : 'temperature_2m,precipitation_probability,precipitation,weather_code',
        timezone: 'Europe/Amsterdam',
      })
      const response = await fetch(`${endpoint}?${params}`)
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`)
      const data = await response.json() as {
        hourly?: {
          time: string[]
          temperature_2m?: number[]
          precipitation_probability?: number[]
          precipitation?: number[]
          rain?: number[]
          weather_code?: number[]
        }
        error?: boolean
        reason?: string
      }
      if (data.error || !data.hourly) throw new Error(data.reason ?? 'Open-Meteo returned no hourly data')

      for (const event of rangeEvents) {
        const indices = ['13:00', '14:00', '15:00'].map((time) =>
          data.hourly!.time.findIndex((hour) => hour === `${event.date}T${time}`)
        )
        if (indices.some((index) => index < 0)) continue
        const temperatures = indices.map((index) => data.hourly!.temperature_2m?.[index]).filter((value): value is number => value != null)
        const probabilities = indices.map((index) => data.hourly!.precipitation_probability?.[index]).filter((value): value is number => value != null)
        const precipitation = indices.map((index) => data.hourly!.precipitation?.[index] ?? data.hourly!.rain?.[index]).filter((value): value is number => value != null)
        const codes = indices.map((index) => data.hourly!.weather_code?.[index]).filter((value): value is number => value != null)
        const weather = {
          temperature: average(temperatures),
          precipitationProbability: average(probabilities),
          precipitation: average(precipitation),
          weatherCode: mostCommon(codes),
          hourlyTemperatures: temperatures,
          hourlyPrecipitation: precipitation,
          hourlyPrecipitationProbability: probabilities,
          hourlyWeatherCodes: codes,
          isPast: past,
        }
        const { error: upsertError } = await supabase.from('weather_cache').upsert({
          event_id: event.id,
          event_date: event.date,
          weather,
          fetched_at: new Date().toISOString(),
        })
        if (upsertError) throw upsertError
      }
    }

    await fetchRange(futureEvents, 'https://api.open-meteo.com/v1/forecast', false)
    await fetchRange(pastEvents, 'https://archive-api.open-meteo.com/v1/archive', true)

    return new Response(JSON.stringify({
      updated: futureEvents.length + pastEvents.length,
      outsideForecastWindow: outsideForecastWindow.map((event) => event.id),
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
