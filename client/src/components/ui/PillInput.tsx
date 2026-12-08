import type { ComponentProps, ReactNode } from 'react'

interface PillInputProps extends Omit<ComponentProps<'input'>, 'size'> {
  endAdornment?: ReactNode
}

const textClasses = 'min-w-0 flex-1 border-0 bg-transparent font-sans text-[16px] font-[460] text-white outline-none focus:outline-none'

export default function PillInput({ endAdornment, className = '', ...props }: PillInputProps) {
  return (
    <div
      className={`flex min-h-14 w-full items-center gap-1 rounded-full border border-transparent bg-white/[0.08] pl-6 shadow-none hover:bg-white/[0.11] has-[input:focus]:border-white/20 has-[input:focus]:bg-white/[0.14] motion-safe:transition-colors ${
        endAdornment ? 'pr-1.5' : 'pr-6'
      }`}
    >
      <input
        className={`h-12 ${textClasses} placeholder:text-muted-light ${className}`}
        {...props}
      />
      {endAdornment}
    </div>
  )
}

type PillTextareaProps = ComponentProps<'textarea'> & { endAdornment?: ReactNode }

/** Multi-line PillInput. Darker, to stay readable over the light foot of the page. */
export function PillTextarea({ endAdornment, className = '', ...props }: PillTextareaProps) {
  return (
    <div className="flex min-h-14 w-full items-end gap-1 rounded-[1.75rem] border border-white/15 bg-surface-ink/55 py-1.5 pr-1.5 pl-6 has-[textarea:focus]:border-white/40 motion-safe:transition-colors">
      <textarea
        className={`resize-none self-center py-2.5 leading-6 ${textClasses} placeholder:text-slate-300 ${className}`}
        {...props}
      />
      {endAdornment}
    </div>
  )
}
