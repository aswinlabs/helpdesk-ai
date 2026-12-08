import { useLocation } from 'react-router'
import { AuthPage, WakingUpHint } from './components/auth'
import { ErrorBanner } from './components/ui'
import { useAuth, type AuthMode } from './hooks/useAuth'
import AppRoutes from './routes/AppRoutes'

function App() {
  const { pathname } = useLocation()
  const mode: AuthMode = pathname === '/signup' ? 'create-account' : 'sign-in'
  const { session, wakingUp, retrySession, signOut, form } = useAuth(mode)

  if (session.status === 'loading') {
    return (
      <AuthPage>
        <p role="status" className="text-center text-sm text-slate-200">
          Checking your session…
        </p>
        <WakingUpHint visible={wakingUp} />
      </AuthPage>
    )
  }

  if (session.status === 'failed') {
    return (
      <AuthPage>
        <ErrorBanner
          message={session.message}
          onRetry={session.retry ? retrySession : undefined}
        />
      </AuthPage>
    )
  }

  const user = session.status === 'signed-in' ? session.user : null

  return <AppRoutes user={user} form={form} onSignOut={signOut} />
}

export default App
