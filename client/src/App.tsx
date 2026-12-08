import { useLocation } from 'react-router'
import { AuthPage } from './components/auth'
import SessionSkeleton from './components/SessionSkeleton'
import { ErrorBanner } from './components/ui'
import { useAuth, type AuthMode } from './hooks/useAuth'
import AppRoutes from './routes/AppRoutes'

function App() {
  const { pathname } = useLocation()
  const mode: AuthMode = pathname === '/signup' ? 'create-account' : 'sign-in'
  const auth = useAuth(mode)
  const { session, wakingUp, retrySession } = auth

  if (session.status === 'loading') {
    return <SessionSkeleton pathname={pathname} wakingUp={wakingUp} />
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

  return (
    <AppRoutes
      user={user}
      form={auth.form}
      signingOut={auth.signingOut}
      signOutError={auth.signOutError}
      onSignOut={auth.signOut}
      onSessionExpired={auth.expireSession}
      verifySession={auth.verifySession}
      isSessionCurrent={auth.isSessionCurrent}
    />
  )
}

export default App
