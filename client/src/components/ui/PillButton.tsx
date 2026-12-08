import type { ComponentProps } from 'react'

type Variant = 'surface' | 'ghost-light' | 'glass' | 'row' | 'text-light'

type Props = ComponentProps<'button'> & {
  variant?: Variant
  icon?: boolean
  weight?: 'semibold' | 'normal'
}

const variantClasses: Record<Variant, string> = {
  surface:
    'bg-white text-surface-ink enabled:hover:bg-slate-100 disabled:bg-white/45 disabled:text-surface-ink/75 focus-visible:outline-white/70',
  'ghost-light':
    'text-muted-light hover:bg-white/10 hover:text-white focus-visible:outline-white/70',
  glass:
    'bg-surface-ink/40 text-white enabled:hover:bg-surface-ink/60 disabled:opacity-60 focus-visible:outline-white/70',
  row: 'text-white hover:bg-white/10 aria-[current=page]:bg-white/15 focus-visible:outline-white/70',
  'text-light':
    'font-semibold tracking-[-0.0075em] text-white underline-offset-4 enabled:hover:underline disabled:opacity-60 focus-visible:outline-white/70',
}

export default function PillButton({
  variant = 'surface',
  icon = false,
  weight = 'semibold',
  type = 'button',
  className = '',
  ...props
}: Props) {
  const isText = variant === 'text-light'
  const sizing = icon ? 'size-11 shrink-0' : isText ? 'min-h-11 px-1' : 'min-h-11 px-4'
  const fontWeight = weight === 'normal' ? 'font-normal' : 'font-semibold'
  const base =
    `inline-flex items-center justify-center rounded-full ${fontWeight} enabled:cursor-pointer motion-safe:transition motion-safe:enabled:active:scale-95 disabled:cursor-default`

  return (
    <button
      type={type}
      className={`${base} ${sizing} ${variantClasses[variant]} ${className}`}
      {...props}
    />
  )
}
