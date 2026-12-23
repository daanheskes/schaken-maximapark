import { Switch as SwitchPrimitive } from '@base-ui/react/switch'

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
  className,
  onCheckedChange,
  ...props
}: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      {...props}
      onCheckedChange={onCheckedChange ? (checked) => onCheckedChange(checked) : undefined}
      nativeButton
      render={<button type="button" />}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-zinc-700 bg-zinc-800 p-0.5 transition-colors data-checked:border-green-600 data-checked:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
    >
      <SwitchPrimitive.Thumb className="block size-3.5 rounded-full bg-zinc-300 shadow-sm transition-transform duration-150 data-checked:translate-x-4 data-checked:bg-white" />
    </SwitchPrimitive.Root>
  )
}
