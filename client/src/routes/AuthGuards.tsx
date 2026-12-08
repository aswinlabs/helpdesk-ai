import { Navigate, Outlet, useLocation } from 'react-router'
import { chatReturnTo } from './chatReturnTo'

export function RequireAuth({ signedIn }: { signedIn: boolean }) {
  const { pathname } = useLocation()
  return signedIn ? <Outlet /> : (
    <Navigate to="/login" replace state={{ returnTo: chatReturnTo(pathname) }} />
  )
}

export function RequireGuest({ signedIn }: { signedIn: boolean }) {
  const { state } = useLocation()
  return signedIn ? <Navigate to={chatReturnTo(state?.returnTo) ?? '/'} replace /> : <Outlet />
}
