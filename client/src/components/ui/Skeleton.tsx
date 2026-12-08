import type { ReactNode } from 'react'

/**
 * A pulsing placeholder. Size it with classes, or pass the text it stands in for:
 * the text stays invisible, so the shape wraps the same way at every screen width.
 */
export default function Skeleton({ className = '', children }: { className?: string; children?: ReactNode }) {
  return (
    <div aria-hidden="true" className={`bg-white/10 text-transparent select-none motion-safe:animate-pulse ${className}`}>
      {children}
    </div>
  )
}
