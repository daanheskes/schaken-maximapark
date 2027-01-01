import React from 'react'
import { CalendarIcon, Wind } from 'lucide-react'
import { formatTimeHM } from './timeWindow'
import { formatWind } from './weather'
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
  onClose?: () => void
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
  onHoverChange,
  onFocusChange,
}: WeatherPopoverProps): React.JSX.Element {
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
  const chanceLabel = !weather.isPast && weatherProbability != null ? ` · ${Math.round(weatherProbability)}% kans` : ''
  const tempLabel = weather.temperature != null ? ` · ${Math.round(weather.temperature)} °C` : ''
  const showWindWarning = weather.tooWindy && !weather.isPast
  const compactBars = weather.hourlyTimes.length > 4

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
        {weather.temperature != null && (
          <span className="text-sm font-medium">{Math.round(weather.temperature)}°</span>
        )}
        {showWindWarning && <Wind className="h-4 w-4 text-amber-400" aria-label="Te veel wind" />}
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
        {weather.apparentTemperature != null && (
          <p className="text-zinc-400">Gevoelstemperatuur {Math.round(weather.apparentTemperature)} °C</p>
        )}
        {showWindWarning && (
          <p className="mt-2 rounded-md border border-amber-500/60 bg-amber-950/50 px-2 py-1 text-xs text-amber-200">
            <span className="font-semibold">Te veel wind om in het park te schaken.</span> {formatWind(weather)}.
          </p>
        )}
        <div className={`mt-3 flex h-20 items-end rounded-md bg-zinc-900 px-2 pt-2 ${compactBars ? 'gap-1' : 'gap-3'}`}>
          {weather.hourlyTimes.map((time, index) => {
            const hourLabel = formatTimeHM(new Date(time))
            const amount = weather.hourlyPrecipitation[index] ?? 0
            const probability = weather.hourlyPrecipitationProbability[index] ?? 0
            const heightPercent = Math.max(
              4,
              Math.min(100, amount > 0.1 ? Math.sqrt(amount / 5) * 100 : probability * 0.4)
            )
            return (
              <div key={time} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                {!compactBars && (
                  <span className="whitespace-nowrap text-[9px] text-zinc-300">
                    {amount.toFixed(1).replace('.', ',')} mm
                  </span>
                )}
                <div className="w-full rounded-sm bg-sky-500/70" style={{ height: `${heightPercent}%` }} />
                <span className="text-[10px] text-zinc-500">
                  {hourLabel.slice(0, 2)}
                  {compactBars ? '' : 'u'}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}