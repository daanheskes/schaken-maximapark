import React, { useEffect, useRef } from 'react'
import { CalendarIcon } from 'lucide-react'
import { HOUR_IN_MS } from './time'
import { formatTimeHM } from './timeWindow'
import { getWeatherDescription, getWeatherIcon } from './weatherFormat'
import type { WeatherSummary } from './types'

interface WeatherPopoverProps {
  eventId: string
  eventStart: Date
  startLabel: string
  endLabel: string
  weather: WeatherSummary | null | undefined
  isOpen: boolean
  isVisible: boolean
  onToggleOpen: () => void
  onClose?: () => void
  onHoverChange: (hovered: boolean) => void
  onFocusChange: (focused: boolean) => void
}

const getAverageWeatherCode = (weatherCodes: number[], fallback?: number): number | undefined => {
  if (weatherCodes.length === 0) return fallback
  const counts = new Map<number, number>()
  weatherCodes.forEach((code) => counts.set(code, (counts.get(code) ?? 0) + 1))
  const highestCount = Math.max(...counts.values())
  const mostCommonCodes = [...counts.entries()].filter(([, count]) => count === highestCount).map(([code]) => code)
  if (mostCommonCodes.length === 1) return mostCommonCodes[0]
  const roundedAverage = Math.round(weatherCodes.reduce((sum, code) => sum + code, 0) / weatherCodes.length)
  return mostCommonCodes.reduce((closest, code) =>
    Math.abs(code - roundedAverage) < Math.abs(closest - roundedAverage) ? code : closest
  )
}

export function WeatherPopover({
  eventId,
  eventStart,
  startLabel,
  endLabel,
  weather,
  isOpen,
  isVisible,
  onToggleOpen,
  onHoverChange,
  onFocusChange,
}: WeatherPopoverProps): React.JSX.Element {
  const lastWeatherRef = useRef<WeatherSummary | null>(null)

  useEffect(() => {
    if (weather) {
      lastWeatherRef.current = weather
    }
  }, [weather])

  const effectiveWeather = weather ?? lastWeatherRef.current

  if (!effectiveWeather) {
    return <CalendarIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-zinc-400" />
  }

  const weatherProbability = effectiveWeather.precipitationProbability
  const weatherPrecipitation = effectiveWeather.precipitation
  const rainExpected =
    effectiveWeather.hourlyPrecipitation.some((amount) => amount > 0.1) ||
    (effectiveWeather.hourlyPrecipitation.length === 0 &&
      weatherPrecipitation != null &&
      weatherPrecipitation > 0.1)
  const rainConcern =
    !rainExpected &&
    !effectiveWeather.isPast &&
    ((weatherProbability != null && weatherProbability >= 50) ||
      effectiveWeather.hourlyPrecipitationProbability.some((probability) => probability >= 70))
  const averageWeatherCode = getAverageWeatherCode(
    effectiveWeather.hourlyWeatherCodes ?? [],
    effectiveWeather.weatherCode
  )
  const weatherDescription = getWeatherDescription(averageWeatherCode)
  const weatherAmount = weatherPrecipitation != null ? `${weatherPrecipitation.toFixed(1).replace('.', ',')} mm` : null
  const WeatherIcon = getWeatherIcon(averageWeatherCode, rainExpected)
  const chanceLabel =
    !effectiveWeather.isPast && weatherProbability != null ? ` · ${Math.round(weatherProbability)}% kans` : ''
  const tempLabel = effectiveWeather.temperature != null ? ` · ${Math.round(effectiveWeather.temperature)} °C` : ''

  return (
    <div
      className="group/weather relative shrink-0"
      data-weather-popover={eventId}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onFocusChange(true)}
      onBlur={(focusEvent) => {
        if (focusEvent.currentTarget.contains(focusEvent.relatedTarget as Node | null)) return
        onFocusChange(false)
      }}
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className={`flex items-center gap-1 rounded-md px-1.5 py-1 ${
          rainExpected || rainConcern ? 'text-sky-400' : 'text-zinc-400'
        } transition-colors hover:bg-zinc-800`}
      >
        <WeatherIcon className="h-5 w-5" />
        {effectiveWeather.temperature != null && (
          <span className="text-sm font-medium">{Math.round(effectiveWeather.temperature)}°</span>
        )}
      </button>
      <div
        className={`absolute left-0 top-full z-[100] mt-2 w-72 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm shadow-2xl ${
          isVisible ? 'pointer-events-auto block' : 'pointer-events-none hidden'
        }`}
        role="tooltip"
      >
        <p className="mb-1 font-medium text-zinc-200">
          Weersverwachting {startLabel}–{endLabel}
        </p>
        <p className="text-zinc-300">
          {weatherDescription}
          {rainExpected || rainConcern ? chanceLabel : ''}
          {tempLabel}
          {weatherAmount && (rainExpected || rainConcern) ? ` · ${weatherAmount}` : ''}
        </p>
        <div className="mt-3 flex h-20 items-end gap-3 rounded-md bg-zinc-900 px-2 pt-2">
          {[0, 1, 2].map((hourOffset) => {
            const slotDate = new Date(eventStart.getTime() + hourOffset * HOUR_IN_MS)
            const hourLabel = formatTimeHM(slotDate)
            const amount = effectiveWeather.hourlyPrecipitation[hourOffset] ?? 0
            const probability = effectiveWeather.hourlyPrecipitationProbability[hourOffset] ?? 0
            const heightPercent = Math.max(
              4,
              Math.min(100, amount > 0.1 ? Math.sqrt(amount / 5) * 100 : probability * 0.4)
            )
            return (
              <div key={hourOffset} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="whitespace-nowrap text-[9px] text-zinc-300">
                  {amount.toFixed(1).replace('.', ',')} mm
                </span>
                <div className="w-full rounded-sm bg-sky-500/70" style={{ height: `${heightPercent}%` }} />
                <span className="text-[10px] text-zinc-500">{hourLabel.slice(0, 2)}u</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}