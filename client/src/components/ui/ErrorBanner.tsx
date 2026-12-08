import PillButton from './PillButton'

interface Props {
  message: string
  onRetry?: () => void
  id?: string
}

export default function ErrorBanner({ message, onRetry, id }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 rounded-3xl bg-error-dark-surface/65 px-4 py-3 text-error-dark">
      <p id={id} role="alert" className="min-w-0 flex-1 basis-40">{message}</p>
      {onRetry && <PillButton variant="text" className="text-white" onClick={onRetry}>Retry</PillButton>}
    </div>
  )
}
