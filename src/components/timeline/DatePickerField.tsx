import React, { useEffect, useRef, useState } from 'react'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import { nl } from 'date-fns/locale'
import { Button } from '@ui/button'

interface DatePickerFieldProps {
  value: string // YYYY-MM-DD
  minDate: Date
  maxDate?: Date
  onChange: (nextIsoDate: string) => void
  error?: string | null
}

function parseIsoDate(value: string): Date | undefined {
  if (!value) return undefined
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return undefined
  return new Date(y, m - 1, d)
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function normalizeDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function DatePickerField({
  value,
  minDate,
  maxDate,
  onChange,
  error,
}: DatePickerFieldProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const selectedDate = parseIsoDate(value)
  const normalizedMin = normalizeDay(minDate)
  const normalizedMax = maxDate ? normalizeDay(maxDate) : undefined

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const label = selectedDate
    ? selectedDate.toLocaleDateString('nl-NL', {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Kies een datum'

  const disabledMatchers = normalizedMax
    ? [{ before: normalizedMin }, { after: normalizedMax }]
    : [{ before: normalizedMin }]

  return (
    <div ref={containerRef} className="relative min-w-0">
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen((prev) => !prev)}
        className={`min-w-0 w-full justify-between border bg-zinc-900 px-3 py-2 font-normal text-white hover:bg-zinc-800/80 ${
          error ? 'border-red-500' : 'border-zinc-700'
        }`}
      >
        <span className="min-w-0 truncate capitalize">{label}</span>
        <CalendarIcon className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Kalender"
          className="absolute left-0 top-full z-[300] mt-2 rounded-xl border border-zinc-700 bg-zinc-950 p-3 shadow-2xl"
        >
          <DayPicker
            mode="single"
            locale={nl}
            weekStartsOn={1}
            selected={selectedDate}
            defaultMonth={selectedDate ?? normalizedMin}
            startMonth={normalizedMin}
            endMonth={normalizedMax}
            disabled={disabledMatchers}
            onSelect={(day) => {
              if (!day) return
              onChange(toIsoDate(day))
              setOpen(false)
            }}
            components={{
              Chevron: ({ orientation }) =>
                orientation === 'left' ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                ),
            }}
            classNames={{
              root: 'text-sm text-zinc-100',
              months: 'relative flex flex-col',
              month_caption: 'flex h-9 items-center justify-center font-medium capitalize',
              nav: 'absolute inset-x-0 top-0 flex h-9 items-center justify-between px-1',
              button_previous:
                'inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30',
              button_next:
                'inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30',
              month_grid: 'mt-2 border-collapse',
              weekdays: 'flex',
              weekday: 'w-9 text-center text-xs font-medium text-zinc-400 uppercase',
              week: 'mt-1 flex',
              day: 'h-9 w-9 p-0 text-center rounded-md overflow-hidden [&[data-selected]_button]:!rounded-md [&[data-selected]_button]:!bg-green-600 [&[data-selected]_button]:!text-white [&[data-selected]_button]:!font-semibold [&[data-selected]_button:hover]:!bg-green-500',
              day_button:
                'h-9 w-9 rounded-md text-sm text-zinc-200 transition-colors hover:bg-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/60',
              selected: '',
              today: '[&>button]:border [&>button]:border-zinc-600 [&>button]:font-semibold [&>button]:text-white',
              outside: 'opacity-45 [&>button]:text-zinc-500',
              disabled: 'cursor-not-allowed opacity-35 [&>button]:cursor-not-allowed [&>button]:hover:bg-transparent',
            }}
          />
        </div>
      )}

      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  )
}