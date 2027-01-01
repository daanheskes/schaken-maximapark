import React, { useEffect, useMemo, useState } from 'react'
import { Wind } from 'lucide-react'
import { Button } from '@ui/button'
import { DatePickerField } from './DatePickerField'
import { DEFAULT_DURATION_HOURS } from './time'
import { EVENT_TAGS, formatLeadTimeRequirement, formatTimeHM } from './timeWindow'
import { describeWind, summarizeWeather } from './weather'
import { getWeatherDescription } from './weatherFormat'
import type { CreateEventInput, EventItem, EventTag, EventVisibility, ForecastHourly } from './types'

interface CreateEventModalProps {
  isOpen: boolean
  forecast: ForecastHourly | null
  isAdmin: boolean
  isSubmitting: boolean
  event?: EventItem
  error?: string | null
  onClose: () => void
  onSubmit: (input: CreateEventInput) => Promise<boolean>
}

const HOUR_OPTIONS = Array.from({ length: 13 }, (_, idx) => String(idx + 8).padStart(2, '0'))
const MINUTE_OPTIONS = ['00', '15', '30', '45']
const MAX_ADVANCE_DAYS = 28
const MIN_TITLE_LENGTH = 10
const MAX_TITLE_LENGTH = 40

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function minutesForExistingTime(event: EventItem, hour: string): string[] {
  const [originalHour, originalMinute] = formatTimeHM(event.startsAt).split(':')
  return hour === originalHour ? [...new Set([...MINUTE_OPTIONS, originalMinute])].sort() : MINUTE_OPTIONS
}

function hasSlotsOnDate(now: Date, todayIso: string, date: string): boolean {
  if (date !== todayIso) return true
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  return HOUR_OPTIONS.some((hour) =>
    MINUTE_OPTIONS.some((minute) => Number(hour) * 60 + Number(minute) > nowMinutes)
  )
}

function getNextValidSlot(now: Date, todayIso: string, date: string): string {
  if (date !== todayIso) return '13:00'

  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  for (const hour of HOUR_OPTIONS) {
    for (const minute of MINUTE_OPTIONS) {
      const slotMinutes = Number(hour) * 60 + Number(minute)
      if (slotMinutes > nowMinutes) {
        return `${hour}:${minute}`
      }
    }
  }

  return '13:00'
}

export function CreateEventModal({
  isOpen,
  forecast,
  isAdmin,
  isSubmitting,
  event,
  error,
  onClose,
  onSubmit,
}: CreateEventModalProps): React.JSX.Element | null {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    if (!isOpen) return
    setNow(new Date())
    const interval = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(interval)
  }, [isOpen])

  const todayStart = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    [now]
  )
  const todayIso = useMemo(() => toLocalIsoDate(todayStart), [todayStart])
  const todayHasSlots = useMemo(
    () => hasSlotsOnDate(now, todayIso, todayIso),
    [now, todayIso]
  )

  const standardMinDate = useMemo(() => {
    const d = new Date(todayStart)
    if (!todayHasSlots) {
      d.setDate(d.getDate() + 1)
    }
    return d
  }, [todayStart, todayHasSlots])

  const standardMaxDate = useMemo(() => {
    const d = new Date(standardMinDate)
    d.setDate(d.getDate() + MAX_ADVANCE_DAYS)
    return d
  }, [standardMinDate])

  const originalDate = event ? new Date(event.startsAt.getFullYear(), event.startsAt.getMonth(), event.startsAt.getDate()) : null
  const minDate = originalDate && originalDate < todayStart ? originalDate : event ? todayStart : standardMinDate
  const maxDate = originalDate && originalDate > standardMaxDate ? originalDate : standardMaxDate

  const minDateIso = useMemo(() => toLocalIsoDate(minDate), [minDate])
  const maxDateIso = useMemo(() => toLocalIsoDate(maxDate), [maxDate])

  const [title, setTitle] = useState(event?.title ?? '')
  const [titleError, setTitleError] = useState<string | null>(null)
  const [date, setDate] = useState(event ? toLocalIsoDate(event.startsAt) : minDateIso)
  const [dateError, setDateError] = useState<string | null>(null)
  const [startTime, setStartTime] = useState(event ? formatTimeHM(event.startsAt) : '13:00')
  const [timeError, setTimeError] = useState<string | null>(null)
  const [durationHours, setDurationHours] = useState(
    String(event ? event.durationMinutes / 60 : DEFAULT_DURATION_HOURS)
  )
  const [tag, setTag] = useState<EventTag>(event?.tag ?? 'Standaard')
  const [visibility, setVisibility] = useState<EventVisibility>(event?.visibility ?? (isAdmin ? 'public' : 'private'))

  useEffect(() => {
    if (!event && date < minDateIso) {
      setDate(minDateIso)
      setDateError(null)
      setStartTime(getNextValidSlot(now, todayIso, minDateIso))
      setTimeError(null)
    }
  }, [date, event, minDateIso, now, todayIso])

  const isToday = date === todayIso
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const originalDateIso = event ? toLocalIsoDate(event.startsAt) : null
  const originalTime = event ? formatTimeHM(event.startsAt) : null
  const originalTimeExpired = Boolean(event && originalTime && (
    date < todayIso || (isToday && event.startsAt.getHours() * 60 + event.startsAt.getMinutes() <= nowMinutes)
  ))
  const keepingExpiredTime = Boolean(
    event && date === originalDateIso && startTime === originalTime && originalTimeExpired
  )

  const availableHours = useMemo(() => {
    if (event) {
      const originalHour = formatTimeHM(event.startsAt).split(':')[0]
      const hours = [...new Set([...HOUR_OPTIONS, originalHour])].sort()
      if (date < todayIso) return []
      return isToday
        ? hours.filter((hour) => minutesForExistingTime(event, hour)
            .some((minute) => Number(hour) * 60 + Number(minute) > nowMinutes))
        : hours
    }
    if (!isToday) return HOUR_OPTIONS
    return HOUR_OPTIONS.filter((hour) =>
      MINUTE_OPTIONS.some((minute) => Number(hour) * 60 + Number(minute) > nowMinutes)
    )
  }, [date, event, isToday, nowMinutes, todayIso])

  const [startHour, startMinute] = startTime.split(':')

  const hourOptions = useMemo(() => {
    if (event) return availableHours
    if (availableHours.includes(startHour)) return availableHours
    return availableHours.length > 0 ? availableHours : HOUR_OPTIONS
  }, [availableHours, event, startHour])

  const activeHour = keepingExpiredTime ? '' : hourOptions.includes(startHour) ? startHour : (hourOptions[0] ?? '')

  const availableMinutes = useMemo(() => {
    if (event) {
      if (!activeHour) return []
      const minutes = minutesForExistingTime(event, activeHour)
      return isToday
        ? minutes.filter((minute) => Number(activeHour) * 60 + Number(minute) > nowMinutes)
        : minutes
    }
    if (!isToday) return MINUTE_OPTIONS
    if (!activeHour) return MINUTE_OPTIONS
    const filtered = MINUTE_OPTIONS.filter(
      (minute) => Number(activeHour) * 60 + Number(minute) > nowMinutes
    )
    return filtered.length > 0 ? filtered : MINUTE_OPTIONS
  }, [activeHour, event, isToday, nowMinutes])

  const activeMinute = keepingExpiredTime ? '' : availableMinutes.includes(startMinute)
    ? startMinute
    : (availableMinutes[0] ?? '')

  if (!isOpen) return null

  const validateTitle = (nextTitle: string): string | null => {
    const trimmed = nextTitle.trim()
    if (event && trimmed === event.title) return null
    if (trimmed.length < MIN_TITLE_LENGTH) {
      return `De naam moet minimaal ${MIN_TITLE_LENGTH} tekens bevatten.`
    }
    if (trimmed.length > MAX_TITLE_LENGTH) {
      return `De naam mag maximaal ${MAX_TITLE_LENGTH} tekens bevatten.`
    }
    return null
  }

  const validateDate = (nextDate: string): string | null => {
    if (!nextDate || nextDate < minDateIso) {
      return 'De datum mag niet in het verleden liggen.'
    }
    if (nextDate > maxDateIso) {
      return 'Je kunt maximaal 4 weken vooruit plannen.'
    }
    if (event && nextDate < todayIso && nextDate !== originalDateIso) {
      return 'De datum mag niet in het verleden liggen.'
    }
    return null
  }

  const validateStartTime = (nextDate: string, nextTime: string): string | null => {
    if (event && nextDate === originalDateIso && nextTime === originalTime) return null
    if (nextDate < todayIso) return 'De datum mag niet in het verleden liggen.'
    if (nextDate !== todayIso) return null
    const [hour, minute] = nextTime.split(':')
    const slotMinutes = Number(hour) * 60 + Number(minute)
    if (slotMinutes <= nowMinutes) {
      return 'De starttijd moet later zijn dan het huidige tijdstip.'
    }
    return null
  }

  const handleTitleChange = (nextTitle: string): void => {
    setTitle(nextTitle)
    if (titleError !== null) {
      setTitleError(validateTitle(nextTitle))
    }
  }

  const handleDateChange = (nextDate: string): void => {
    setDate(nextDate)
    const nextDateError = validateDate(nextDate)
    setDateError(nextDateError)

    if (nextDateError) {
      setTimeError(null)
      return
    }

    if (event) {
      setTimeError(null)
      return
    }
    const nextSlot = getNextValidSlot(now, todayIso, nextDate)
    setStartTime((current) => {
      const currentValid = validateStartTime(nextDate, current) === null
      return currentValid ? current : nextSlot
    })
    setTimeError(null)
  }

  const handleHourChange = (nextHour: string): void => {
    const minutes = event ? minutesForExistingTime(event, nextHour) : MINUTE_OPTIONS
    const validMinutes = isToday
      ? minutes.filter((minute) => Number(nextHour) * 60 + Number(minute) > nowMinutes)
      : minutes
    const nextMinute = validMinutes.includes(activeMinute) ? activeMinute : (validMinutes[0] ?? '00')
    const nextTime = `${nextHour}:${nextMinute}`
    setStartTime(nextTime)
    setTimeError(validateStartTime(date, nextTime))
  }

  const handleMinuteChange = (nextMinute: string): void => {
    const nextTime = `${activeHour}:${nextMinute}`
    setStartTime(nextTime)
    setTimeError(validateStartTime(date, nextTime))
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmedTitle = title.trim()
    const nextTitleError = validateTitle(trimmedTitle)
    if (nextTitleError) {
      setTitleError(nextTitleError)
      return
    }

    const nextDateError = validateDate(date)
    if (nextDateError) {
      setDateError(nextDateError)
      return
    }

    if (!keepingExpiredTime && (!activeHour || !activeMinute)) {
      setTimeError('Kies een datum met een beschikbare starttijd.')
      return
    }
    const effectiveStartTime = keepingExpiredTime && originalTime ? originalTime : `${activeHour}:${activeMinute}`
    const nextTimeError = validateStartTime(date, effectiveStartTime)
    if (nextTimeError) {
      setTimeError(nextTimeError)
      return
    }

    const ok = await onSubmit({
      title: trimmedTitle,
      date,
      startTime: effectiveStartTime,
      durationHours: Math.max(0.5, Number(durationHours) || 2),
      tag,
      visibility,
    })
    if (ok) {
      setTitle('')
      setTitleError(null)
      setDateError(null)
      setTimeError(null)
      onClose()
    }
  }

  const trimmedLength = title.trim().length
  const isTitleInvalid = Boolean(validateTitle(title))
  const noAvailableTime = !keepingExpiredTime && (!activeHour || !activeMinute)
  const tagLocked = Boolean(event?.tag === 'Toernooi' && (event.tournamentStatus === 'started' || event.tournamentStatus === 'finished'))
  const selectedTime = keepingExpiredTime ? originalTime : activeHour && activeMinute ? `${activeHour}:${activeMinute}` : null
  const weather = selectedTime
    ? summarizeWeather(forecast, new Date(`${date}T${selectedTime}:00`), Math.max(0.5, Number(durationHours) || 2) * 60, now)
    : null

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="event-modal-title" className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-950 p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="event-modal-title" className="text-xl font-semibold">{event ? 'Speelmoment wijzigen' : 'Nieuw speelmoment aanmaken'}</h2>
          <Button variant="ghost" type="button" onClick={onClose}>
            Sluiten
          </Button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="grid gap-1 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300">Naam evenement</span>
              <span
                className={`text-xs ${
                  trimmedLength > 0 && trimmedLength < MIN_TITLE_LENGTH
                    ? 'text-red-400'
                    : title.length >= MAX_TITLE_LENGTH
                      ? 'text-amber-400'
                      : 'text-zinc-500'
                }`}
              >
                {trimmedLength}/{MAX_TITLE_LENGTH} (min. {MIN_TITLE_LENGTH})
              </span>
            </div>
            <input
              required
              type="text"
              minLength={event && title === event.title ? undefined : MIN_TITLE_LENGTH}
              maxLength={Math.max(MAX_TITLE_LENGTH, event?.title.length ?? 0)}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              onBlur={() => setTitleError(validateTitle(title))}
              placeholder="Bijv. Zomertoernooi Máximapark"
              className={`rounded-md border bg-zinc-900 px-3 py-2 text-white ${
                titleError ? 'border-red-500' : 'border-zinc-700'
              }`}
            />
            {titleError && <span className="text-xs text-red-400">{titleError}</span>}
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_minmax(0,0.8fr)]">
            <div className="grid min-w-0 gap-1 text-sm">
              <span className="text-zinc-300">Datum</span>
              <DatePickerField
                value={date}
                minDate={minDate}
                maxDate={maxDate}
                onChange={handleDateChange}
                error={dateError}
              />
            </div>

            <div className="grid min-w-0 gap-1 text-sm">
              <span className="text-zinc-300">Starttijd</span>
              <div className="flex min-w-0 items-center gap-1">
                <select
                  aria-label="Startuur"
                  value={activeHour}
                  onChange={(e) => handleHourChange(e.target.value)}
                  className="min-w-0 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-white"
                >
                  {(keepingExpiredTime || noAvailableTime) && <option value="">–</option>}
                  {hourOptions.map((hour) => (
                    <option key={hour} value={hour}>
                      {hour}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true" className="select-none font-semibold text-zinc-400">
                  :
                </span>
                <select
                  aria-label="Startminuten"
                  value={activeMinute}
                  disabled={!activeHour}
                  onChange={(e) => handleMinuteChange(e.target.value)}
                  className="min-w-0 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-white"
                >
                  {(keepingExpiredTime || noAvailableTime) && <option value="">–</option>}
                  {availableMinutes.map((minute) => (
                    <option key={minute} value={minute}>
                      {minute}
                    </option>
                  ))}
                </select>
              </div>
              {keepingExpiredTime && (
                <p className="text-xs text-zinc-500">Huidige starttijd {originalTime} blijft behouden totdat je een nieuwe tijd kiest.</p>
              )}
              {noAvailableTime && <p className="text-xs text-amber-300">Kies een datum met een beschikbare starttijd.</p>}
              {timeError && <span className="text-xs text-red-400">{timeError}</span>}
            </div>

            <label className="grid min-w-0 gap-1 text-sm">
              <span className="text-zinc-300">Duur (uren)</span>
              <input
                required
                type="number"
                min="0.5"
                max={Math.max(12, (event?.durationMinutes ?? 0) / 60)}
                step={event && event.durationMinutes % 30 !== 0 ? 'any' : '0.5'}
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
                className="min-w-0 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              />
            </label>
          </div>

          {selectedTime && forecast && (
            <div className="rounded-md border border-zinc-800 bg-zinc-900/80 p-3 text-xs text-zinc-300">
              {weather ? (
                <>
                  <span className="font-semibold">Weersverwachting:</span> {getWeatherDescription(weather.weatherCode)}
                  {weather.temperature != null && ` · ${Math.round(weather.temperature)} °C`}
                  {weather.apparentTemperature != null &&
                    ` (voelt als ${Math.round(weather.apparentTemperature)} °C)`}
                  {!weather.isPast && weather.precipitationProbability != null &&
                    ` · ${Math.round(weather.precipitationProbability)}% kans op neerslag`}
                  {describeWind(weather) && (
                    <p className="mt-1 flex items-center gap-1.5 text-zinc-400">
                      <Wind
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 shrink-0 ${weather.tooWindy && !weather.isPast ? 'text-amber-400' : ''}`}
                      />
                      {describeWind(weather)}
                    </p>
                  )}
                </>
              ) : (
                'Voor dit moment is nog geen weersverwachting beschikbaar (maximaal 15 dagen vooruit).'
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-zinc-300">Tag</span>
              <select
                value={tag}
                disabled={tagLocked}
                onChange={(e) => setTag(e.target.value as EventTag)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              >
                {EVENT_TAGS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              {tagLocked && <span className="text-xs text-zinc-500">De tag kan na de start van een toernooi niet meer worden gewijzigd.</span>}
            </label>

            <div className="grid gap-1 text-sm">
              <label htmlFor="event-visibility" className="text-zinc-300">
                Vindbaarheid
              </label>
              <select
                id="event-visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as EventVisibility)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              >
                <option value="private">Privé</option>
                <option value="public">Openbaar</option>
              </select>
            </div>
          </div>

          <div
            role="status"
            aria-live="polite"
            className={`-mt-2 rounded-md border p-3 text-xs ${
              visibility === 'public'
                ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                : 'border-zinc-800 bg-zinc-900/80 text-zinc-300'
            }`}
          >
            {visibility === 'public' ? (
              <>
                <span className="font-semibold">Openbaar:</span>{' '}
                {(event?.visibility === 'public' ? event.publishedByAdmin : isAdmin)
                  ? 'Omdat je beheerder bent, verschijnt dit speelmoment direct op de openbare tijdlijn voor iedereen.'
                  : `Dit speelmoment is bedoeld voor de openbare tijdlijn, maar wordt pas voor iedereen zichtbaar vanaf ${formatLeadTimeRequirement()}. Tot die tijd blijft het besloten voor jou.`}
              </>
            ) : (
              <>
                <span className="font-semibold">Privé:</span> Dit speelmoment komt niet op de
                openbare tijdlijn. Iedereen met de link kan zich inschrijven.
              </>
            )}
          </div>

          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Annuleren
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || Boolean(dateError) || isTitleInvalid || noAvailableTime}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              {isSubmitting ? 'Opslaan...' : event ? 'Wijzigingen opslaan' : 'Evenement aanmaken'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}