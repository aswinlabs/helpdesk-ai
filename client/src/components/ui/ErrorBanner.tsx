import type { Ref } from 'react'
import PillButton from './PillButton'

interface Props {
  message: string
  onRetry?: () => void
  retrying?: boolean
  retryRef?: Ref<HTMLButtonElement>
  id?: string
}

export default function ErrorBanner({ message, onRetry, retrying = false, retryRef, id }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 rounded-3xl bg-error-dark-surface/90 px-4 py-3 text-error-dark motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:starting:-translate-y-1 motion-safe:starting:opacity-0">
      <p id={id} role="alert" className="min-w-0 flex-1 basis-40">{message}</p>
      {onRetry && (
        <PillButton ref={retryRef} variant="text-light" onClick={onRetry} disabled={retrying}>
          Retry
        </PillButton>
      )}
    </div>
  )
}
