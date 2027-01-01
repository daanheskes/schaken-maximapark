import { HOUR_IN_MS, MINUTE_IN_MS } from './time.ts'
import type { ForecastHourly, WeatherSummary } from './types.ts'

export const FORECAST_CACHE_KEY = 'maximapark_knmi_15d'

// Too windy for chess in a park: 6 Bft or more, or gusts that knock pieces over.
const MAX_WIND_SPEED_KMH = 39
const MAX_WIND_GUSTS_KMH = 50

const BEAUFORT_LOWER_BOUNDS_KMH = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118]

export const toBeaufort = (kmh: number): number =>
  BEAUFORT_LOWER_BOUNDS_KMH.filter((bound) => Math.round(kmh) >= bound).length

export function getWindWarning(weather: Pick<WeatherSummary, 'windSpeed' | 'windGusts'>): string | null {
  const strongWind = (weather.windSpeed ?? 0) >= MAX_WIND_SPEED_KMH
  const strongGusts = (weather.windGusts ?? 0) >= MAX_WIND_GUSTS_KMH
  if (strongWind && strongGusts) return 'Te veel wind en te harde windstoten om prettig in het park te schaken.'
  if (strongWind) return 'Te veel wind om prettig in het park te schaken.'
  if (strongGusts) return 'Te harde windstoten om prettig in het park te schaken.'
  return null
}

export function describeWind(weather: WeatherSummary): string | null {
  if (weather.windSpeed == null) return null
  const force = toBeaufort(weather.windSpeed)
  const description =
    force <= 1 ? 'Vrijwel windstil'
      : force === 2 ? 'Weinig wind'
        : force === 3 ? 'Licht briesje'
          : force === 4 ? 'Matige wind'
            : force === 5 ? 'Stevige wind'
              : force === 6 ? 'Harde wind'
                : 'Zeer harde wind'
  return (weather.windGusts ?? 0) >= MAX_WIND_GUSTS_KMH ? `${description}, met flinke windstoten` : description
}

const isNumber = (value: number | null | undefined): value is number => value != null

const average = (values: number[]): number | undefined =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined

const highest = (values: number[]): number | undefined => (values.length ? Math.max(...values) : undefined)

const dominantCode = (codes: number[]): number | undefined => {
  if (!codes.length) return undefined
  const counts = new Map<number, number>()
  codes.forEach((code) => counts.set(code, (counts.get(code) ?? 0) + 1))
  const highestCount = Math.max(...counts.values())
  const mean = average(codes) as number
  return [...counts.entries()]
    .filter(([, count]) => count === highestCount)
    .map(([code]) => code)
    .reduce((closest, code) => (Math.abs(code - mean) < Math.abs(closest - mean) ? code : closest))
}

export const formatWind = (weather: WeatherSummary): string =>
  [
    weather.windSpeed != null
      ? `Windkracht ${toBeaufort(weather.windSpeed)} (${Math.round(weather.windSpeed)} km/u)`
      : null,
    weather.windGusts != null ? `windstoten tot ${Math.round(weather.windGusts)} km/u` : null,
  ]
    .filter(Boolean)
    .join(', ')

/** Returns null when the forecast does not cover the whole event. */
export function summarizeWeather(
  hourly: ForecastHourly | null,
  start: Date,
  durationMinutes: number,
  now: Date
): WeatherSummary | null {
  if (!hourly) return null
  const end = start.getTime() + durationMinutes * MINUTE_IN_MS
  const indexByTime = new Map(hourly.time.map((seconds, index) => [seconds * 1000, index]))
  const slots: Array<{ time: number; from: number; to: number }> = []

  for (let time = Math.floor(start.getTime() / HOUR_IN_MS) * HOUR_IN_MS; time < end; time += HOUR_IN_MS) {
    const from = indexByTime.get(time)
    const to = indexByTime.get(time + HOUR_IN_MS)
    if (from == null || to == null || hourly.temperature_2m[from] == null) return null
    slots.push({ time, from, to })
  }
  if (!slots.length) return null

  // Open-Meteo reports precipitation and gusts over the preceding hour, so those use `to`.
  const precipitation = slots.map(({ to }) => hourly.precipitation[to] ?? 0)
  const probability = slots.map(({ to }) => hourly.precipitation_probability[to] ?? 0)
  const hourlyWind = slots.map(({ from, to }) => ({
    windSpeed: highest([hourly.wind_speed_10m[from], hourly.wind_speed_10m[to]].filter(isNumber)),
    windGusts: hourly.wind_gusts_10m[to] ?? undefined,
  }))
  const windSpeed = highest(hourlyWind.map((wind) => wind.windSpeed).filter(isNumber))
  const windGusts = highest(hourlyWind.map((wind) => wind.windGusts).filter(isNumber))

  return {
    temperature: average(slots.map(({ from }) => hourly.temperature_2m[from]).filter(isNumber)),
    apparentTemperature: average(slots.map(({ from }) => hourly.apparent_temperature[from]).filter(isNumber)),
    precipitation: average(precipitation),
    precipitationProbability: average(probability),
    weatherCode: dominantCode(slots.map(({ from }) => hourly.weather_code[from]).filter(isNumber)),
    windSpeed,
    windGusts,
    tooWindy: getWindWarning({ windSpeed, windGusts }) !== null,
    hourlyTimes: slots.map(({ time }) => time),
    hourlyTemperatures: slots.map(({ from }) => hourly.temperature_2m[from] as number),
    hourlyWeatherCodes: slots.map(({ from }) => hourly.weather_code[from] ?? undefined),
    hourlyWindWarnings: hourlyWind.map(getWindWarning),
    hourlyPrecipitation: precipitation,
    hourlyPrecipitationProbability: probability,
    isPast: end < now.getTime(),
  }
}
