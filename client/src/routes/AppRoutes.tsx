import { Navigate, Outlet, Route, Routes } from 'react-router'
import type { AuthUser } from '../api'
import { AuthForm, AuthPage } from '../components/auth'
import type { AuthFormProps } from '../components/auth/AuthForm'
import ChatPage, { type ChatPageProps } from '../components/chat/ChatPage'
import { RequireAuth, RequireGuest } from './AuthGuards'

interface AppRoutesProps extends Omit<ChatPageProps, 'user' | 'moveFocus'> {
  user: AuthUser | null
  form: AuthFormProps
}

export default function AppRoutes({
  user,
  form,
  ...chatProps
}: AppRoutesProps) {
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
        {/* One ChatPage for both paths, so the first reply does not remount it. */}
        <Route
          element={
            user && (
              <ChatPage
                // A different account never sees the previous one's messages.
                key={user.id}
                user={user}
                moveFocus={form.moveFocus}
                {...chatProps}
              />
            )
          }
        >
          <Route path="/" element={null} />
          <Route path="/c/:id" element={null} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
