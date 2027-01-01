import React, { useEffect, useRef } from 'react'
import { CalendarIcon, Wind } from 'lucide-react'
import { formatTimeHM } from './timeWindow'
import { describeWind, formatWind, getWindWarning } from './weather'
import { getWeatherDescription, getWeatherIcon } from './weatherFormat'
import type { WeatherSummary } from './types'

interface WeatherPopoverProps {
  eventId: string
  startLabel: string
  endLabel: string
  weather: WeatherSummary | null | undefined
  isOpen: boolean
  isVisible: boolean
  onToggleOpen: () => void
  onClose: () => void
  onHoverChange: (hovered: boolean) => void
  onFocusChange: (focused: boolean) => void
}

export function WeatherPopover({
  eventId,
  startLabel,
  endLabel,
  weather,
  isOpen,
  isVisible,
  onToggleOpen,
  onClose,
  onHoverChange,
  onFocusChange,
}: WeatherPopoverProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isVisible) return

    const handlePointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && containerRef.current && !containerRef.current.contains(event.target)) {
        onClose()
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isVisible, onClose])

  if (!weather) {
    return <CalendarIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-zinc-400" />
  }

  const weatherProbability = weather.precipitationProbability
  const weatherPrecipitation = weather.precipitation
  const rainExpected = weather.hourlyPrecipitation.some((amount) => amount > 0.1)
  const rainConcern =
    !rainExpected &&
    !weather.isPast &&
    ((weatherProbability != null && weatherProbability >= 50) ||
      weather.hourlyPrecipitationProbability.some((probability) => probability >= 70))
  const weatherDescription = getWeatherDescription(weather.weatherCode)
  const weatherAmount = weatherPrecipitation != null ? `${weatherPrecipitation.toFixed(1).replace('.', ',')} mm` : null
  const WeatherIcon = getWeatherIcon(weather.weatherCode, rainExpected)
  const chanceLabel =
    (!weather.isPast || weather.snapshotCapturedAt) && weatherProbability != null
      ? ` · ${Math.round(weatherProbability)}% kans op neerslag`
      : ''
  const tempLabel = weather.temperature != null ? ` · ${Math.round(weather.temperature)} °C` : ''
  const windWarning = weather.isPast ? null : getWindWarning(weather)
  const windDescription = describeWind(weather)

  return (
    <div
      ref={containerRef}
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
        {weather.temperature != null && (
          <span className="text-sm font-medium">{Math.round(weather.temperature)}°</span>
        )}
        {windWarning && <Wind className="h-4 w-4 text-amber-400" aria-label={windWarning} />}
      </button>
      <div
        className={`absolute left-0 top-full z-[100] mt-2 w-72 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm shadow-2xl ${
          isVisible ? 'pointer-events-auto block' : 'pointer-events-none hidden'
        }`}
        role="tooltip"
      >
        <p className="mb-1 font-medium text-zinc-200">
          Weersverwachting {startLabel}–{endLabel}{weather.snapshotCapturedAt ? ' (opgeslagen)' : ''}
        </p>
        {weather.snapshotCapturedAt && weather.snapshotForecastFetchedAt && (
          <p className="mb-1 text-xs text-zinc-400">
            Opgeslagen {new Date(weather.snapshotCapturedAt).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' })};
            verwachting opgehaald {new Date(weather.snapshotForecastFetchedAt).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' })}.
          </p>
        )}
        <p className="text-zinc-300">
          {weatherDescription}
          {tempLabel}
          {chanceLabel}
          {weatherAmount && (rainExpected || rainConcern) ? ` · ${weatherAmount}` : ''}
        </p>
        {weather.apparentTemperature != null && (
          <p className="text-zinc-400">Gevoelstemperatuur {Math.round(weather.apparentTemperature)} °C</p>
        )}
        {windDescription && <p className="text-zinc-400">{windDescription}</p>}
        {windWarning && (
          <p className="mt-2 rounded-md border border-amber-500/60 bg-amber-950/50 px-2 py-1 text-xs text-amber-200">
            <span className="font-semibold">{windWarning}</span> {formatWind(weather)}.
          </p>
        )}
        <div className="mt-3 flex gap-2 overflow-x-auto rounded-md bg-zinc-900 px-2 py-2">
          {weather.hourlyTimes.map((time, index) => {
            const hourLabel = formatTimeHM(new Date(time))
            const amount = weather.hourlyPrecipitation[index] ?? 0
            const probability = weather.hourlyPrecipitationProbability[index] ?? 0
            const heightPercent = Math.max(
              4,
              Math.min(100, amount > 0.1 ? Math.sqrt(amount / 5) * 100 : probability * 0.4)
            )
            const code = weather.hourlyWeatherCodes[index]
            const HourIcon = getWeatherIcon(code, amount > 0.1)
            const hourlyWindWarning = weather.isPast ? null : weather.hourlyWindWarnings[index]
            return (
              <div key={time} className="flex min-w-[2.75rem] flex-1 flex-col items-center gap-1">
                {(!weather.isPast || weather.snapshotCapturedAt) && (
                  <span className="text-[10px] font-medium text-sky-400" title="Kans op neerslag">
                    {Math.round(probability)}%
                  </span>
                )}
                <span className="whitespace-nowrap text-[9px] text-zinc-300">
                  {amount.toFixed(1).replace('.', ',')} mm
                </span>
                <div className="flex h-8 w-full items-end">
                  <div className="w-full rounded-sm bg-sky-500/70" style={{ height: `${heightPercent}%` }} />
                </div>
                <span className="text-[10px] text-zinc-500">{hourLabel.slice(0, 2)}u</span>
                <div className="flex items-center gap-1">
                  <HourIcon className="h-4 w-4 text-zinc-300" aria-label={getWeatherDescription(code)} />
                  {hourlyWindWarning && (
                    <span role="img" aria-label={hourlyWindWarning} title={hourlyWindWarning}>
                      <Wind className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span className="text-xs text-zinc-200">{Math.round(weather.hourlyTemperatures[index])}°</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}