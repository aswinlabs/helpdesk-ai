import type { ComponentProps, ReactNode } from 'react'

interface PillInputProps extends Omit<ComponentProps<'input'>, 'size'> {
  endAdornment?: ReactNode
}

export default function PillInput({ endAdornment, className = '', ...props }: PillInputProps) {
  return (
    <div
      className={`flex min-h-14 w-full items-center gap-1 rounded-full border border-transparent bg-white/[0.08] pl-6 shadow-none hover:bg-white/[0.11] has-[input:focus]:border-white/20 has-[input:focus]:bg-white/[0.14] motion-safe:transition-colors ${
        endAdornment ? 'pr-1.5' : 'pr-6'
      }`}
    >
      <input
        className={`h-12 min-w-0 flex-1 border-0 bg-transparent font-sans text-[16px] font-[460] text-white outline-none placeholder:text-muted-light focus:outline-none ${className}`}
        {...props}
      />
      {endAdornment}
    </div>
  )
}
