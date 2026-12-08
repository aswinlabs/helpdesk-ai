import { Navigate, Outlet } from 'react-router'

export function RequireAuth({ signedIn }: { signedIn: boolean }) {
  return signedIn ? <Outlet /> : <Navigate to="/login" replace />
}

export function RequireGuest({ signedIn }: { signedIn: boolean }) {
  return signedIn ? <Navigate to="/" replace /> : <Outlet />
}
