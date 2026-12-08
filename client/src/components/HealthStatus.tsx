import type { Health } from '../api'

interface Props {
  data: Health | null
  loading: boolean
  error: string | null
  onRetry: () => void
}

function HealthStatus({ data, loading, error, onRetry }: Props) {
  if (loading) return <p className="text-gray-500">Checking server…</p>

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3">
        <p role="alert" className="text-center text-red-600">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="cursor-pointer rounded border border-gray-300 px-4 py-1 hover:bg-gray-100"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!data) return null

  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
      <dt className="text-gray-500">status</dt>
      <dd>{data.status}</dd>
      <dt className="text-gray-500">aiConfigured</dt>
      <dd>{String(data.aiConfigured)}</dd>
      <dt className="text-gray-500">db</dt>
      <dd>{data.db}</dd>
    </dl>
  )
}

export default HealthStatus
