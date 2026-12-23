import { useState } from 'react'

import { cn } from '@/lib/utils'

export interface SwitchProps {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
}

export function Switch({
  checked,
  defaultChecked = false,
  className,
  onCheckedChange,
  disabled,
  id,
  'aria-label': ariaLabel,
}: SwitchProps) {
  const [internalChecked, setInternalChecked] = useState(defaultChecked)
  const isControlled = checked !== undefined
  const isChecked = isControlled ? checked : internalChecked

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-label={ariaLabel}
      id={id}
      disabled={disabled}
      onClick={() => {
        const nextChecked = !isChecked
        if (!isControlled) setInternalChecked(nextChecked)
        onCheckedChange?.(nextChecked)
      }}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-zinc-700 bg-zinc-800 p-0.5 transition-colors data-checked:border-green-600 data-checked:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50',
        isChecked && 'border-green-600 bg-green-600',
        className
      )}
    >
      <span
        className={cn(
          'block size-3.5 rounded-full bg-zinc-300 shadow-sm transition-transform duration-150',
          isChecked && 'translate-x-4 bg-white'
        )}
      />
    </button>
  )
}
