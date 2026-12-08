import HealthStatus from './components/HealthStatus'
import { useHealth } from './hooks/useHealth'

function App() {
  const { data, loading, error, reload } = useHealth()

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">Helpdesk AI</h1>
      <HealthStatus data={data} loading={loading} error={error} onRetry={reload} />
    </main>
  )
}

export default App
