import React, { useEffect, useMemo, useState } from 'react'
import { Button } from '@ui/button'
import { DatePickerField } from './DatePickerField'
import { EVENT_TAGS, formatLeadTimeRequirement } from './timeWindow'
import type { CreateEventInput, EventTag, EventVisibility } from './types'

interface CreateEventModalProps {
  isOpen: boolean
  isAdmin: boolean
  isSubmitting: boolean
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

function splitTime(value: string): { hour: string; minute: string } {
  const [rawHour = '13', rawMinute = '00'] = value.split(':')
  const hour = rawHour.padStart(2, '0')
  const minute = MINUTE_OPTIONS.includes(rawMinute) ? rawMinute : '00'
  return { hour, minute }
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
  isAdmin,
  isSubmitting,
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

  const minDate = useMemo(() => {
    const d = new Date(todayStart)
    if (!todayHasSlots) {
      d.setDate(d.getDate() + 1)
    }
    return d
  }, [todayStart, todayHasSlots])

  const maxDate = useMemo(() => {
    const d = new Date(minDate)
    d.setDate(d.getDate() + MAX_ADVANCE_DAYS)
    return d
  }, [minDate])

  const minDateIso = useMemo(() => toLocalIsoDate(minDate), [minDate])
  const maxDateIso = useMemo(() => toLocalIsoDate(maxDate), [maxDate])

  const [title, setTitle] = useState('')
  const [titleError, setTitleError] = useState<string | null>(null)
  const [date, setDate] = useState(minDateIso)
  const [dateError, setDateError] = useState<string | null>(null)
  const [startTime, setStartTime] = useState('13:00')
  const [timeError, setTimeError] = useState<string | null>(null)
  const [durationHours, setDurationHours] = useState('2')
  const [tag, setTag] = useState<EventTag>('Standaard')
  const [visibility, setVisibility] = useState<EventVisibility>(isAdmin ? 'public' : 'private')

  useEffect(() => {
    if (date < minDateIso) {
      setDate(minDateIso)
      setDateError(null)
      setStartTime(getNextValidSlot(now, todayIso, minDateIso))
      setTimeError(null)
    }
  }, [date, minDateIso, now, todayIso])

  const isToday = date === todayIso
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  const availableHours = useMemo(() => {
    if (!isToday) return HOUR_OPTIONS
    return HOUR_OPTIONS.filter((hour) =>
      MINUTE_OPTIONS.some((minute) => Number(hour) * 60 + Number(minute) > nowMinutes)
    )
  }, [isToday, nowMinutes])

  const { hour: startHour, minute: startMinute } = splitTime(startTime)

  const hourOptions = useMemo(() => {
    if (availableHours.includes(startHour)) return availableHours
    return availableHours.length > 0 ? availableHours : HOUR_OPTIONS
  }, [availableHours, startHour])

  const availableMinutes = useMemo(() => {
    if (!isToday) return MINUTE_OPTIONS
    const activeHour = hourOptions.includes(startHour) ? startHour : hourOptions[0]
    if (!activeHour) return MINUTE_OPTIONS
    const filtered = MINUTE_OPTIONS.filter(
      (minute) => Number(activeHour) * 60 + Number(minute) > nowMinutes
    )
    return filtered.length > 0 ? filtered : MINUTE_OPTIONS
  }, [hourOptions, isToday, nowMinutes, startHour])

  const activeHour = hourOptions.includes(startHour) ? startHour : (hourOptions[0] ?? '13')
  const activeMinute = availableMinutes.includes(startMinute)
    ? startMinute
    : (availableMinutes[0] ?? '00')

  if (!isOpen) return null

  const validateTitle = (nextTitle: string): string | null => {
    const trimmed = nextTitle.trim()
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
    return null
  }

  const validateStartTime = (nextDate: string, nextTime: string): string | null => {
    if (nextDate !== todayIso) return null
    const { hour, minute } = splitTime(nextTime)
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

    const nextSlot = getNextValidSlot(now, todayIso, nextDate)
    setStartTime((current) => {
      const currentValid = validateStartTime(nextDate, current) === null
      return currentValid ? current : nextSlot
    })
    setTimeError(null)
  }

  const handleHourChange = (nextHour: string): void => {
    const validMinutes = isToday
      ? MINUTE_OPTIONS.filter((minute) => Number(nextHour) * 60 + Number(minute) > nowMinutes)
      : MINUTE_OPTIONS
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

    const effectiveStartTime = `${activeHour}:${activeMinute}`
    const nextTimeError = validateStartTime(date, effectiveStartTime)
    if (nextTimeError) {
      setTimeError(nextTimeError)
      return
    }

    const ok = await onSubmit({
      title: trimmedTitle.slice(0, MAX_TITLE_LENGTH),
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
  const isTitleInvalid = trimmedLength < MIN_TITLE_LENGTH || trimmedLength > MAX_TITLE_LENGTH

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-xl border border-zinc-700 bg-zinc-950 p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Nieuw speelmoment aanmaken</h2>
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
              minLength={MIN_TITLE_LENGTH}
              maxLength={MAX_TITLE_LENGTH}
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
                  onChange={(e) => handleMinuteChange(e.target.value)}
                  className="min-w-0 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-white"
                >
                  {availableMinutes.map((minute) => (
                    <option key={minute} value={minute}>
                      {minute}
                    </option>
                  ))}
                </select>
              </div>
              {timeError && <span className="text-xs text-red-400">{timeError}</span>}
            </div>

            <label className="grid min-w-0 gap-1 text-sm">
              <span className="text-zinc-300">Duur (uren)</span>
              <input
                required
                type="number"
                min="0.5"
                max="12"
                step="0.5"
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
                className="min-w-0 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-zinc-300">Tag</span>
              <select
                value={tag}
                onChange={(e) => setTag(e.target.value as EventTag)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              >
                {EVENT_TAGS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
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
                {isAdmin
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

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Annuleren
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || Boolean(dateError) || isTitleInvalid}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              {isSubmitting ? 'Opslaan...' : 'Evenement aanmaken'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}