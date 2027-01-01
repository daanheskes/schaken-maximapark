import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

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
      .select('fetched_at')
      .eq('cache_key', FORECAST_CACHE_KEY)
      .maybeSingle()
    if (cacheError) throw cacheError

    if (cached && Date.now() - new Date(cached.fetched_at).getTime() < FORECAST_TTL_MS) {
      return respond({ status: 'cached', fetchedAt: cached.fetched_at })
    }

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
    const payload = await response.json()
    if (payload.error || !payload.hourly) {
      throw new Error(payload.reason ?? 'Open-Meteo returned no hourly forecast data')
    }

    const fetchedAt = new Date().toISOString()
    const { error: upsertError } = await supabase
      .from('weather_forecast_cache')
      .upsert({ cache_key: FORECAST_CACHE_KEY, payload, fetched_at: fetchedAt })
    if (upsertError) throw upsertError

    return respond({ status: 'fetched', fetchedAt })
  } catch (error) {
    console.error(error)
    return respond({ error: serializeError(error) }, 500)
  }
})
