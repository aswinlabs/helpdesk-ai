import { Navigate, Outlet, Route, Routes } from 'react-router'
import type { AuthUser } from '../api'
import { AuthForm, AuthPage } from '../components/auth'
import type { AuthFormProps } from '../components/auth/AuthForm'
import HomePage from '../components/home/HomePage'
import { RequireAuth, RequireGuest } from './AuthGuards'

interface AppRoutesProps {
  user: AuthUser | null
  form: AuthFormProps
  onSignOut: () => void
}

export default function AppRoutes({ user, form, onSignOut }: AppRoutesProps) {
  const authForm = <AuthForm {...form} />

  return (
    <Routes>
      <Route element={<RequireGuest signedIn={user !== null} />}>
        <Route
          element={
            <AuthPage>
              <Outlet />
            </AuthPage>
          }
        >
          <Route path="/login" element={authForm} />
          <Route path="/signup" element={authForm} />
        </Route>
      </Route>

      <Route element={<RequireAuth signedIn={user !== null} />}>
        <Route
          path="/"
          element={
            user && (
              <HomePage
                user={user}
                busy={form.busy}
                moveFocus={form.moveFocus}
                error={form.error}
                onSignOut={onSignOut}
              />
            )
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
