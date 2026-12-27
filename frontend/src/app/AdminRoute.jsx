import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { clearAuth, getAuth } from '../lib/auth'
import { api } from '../features/live/useLiveMatch'

export default function AdminRoute() {
  const auth = getAuth()
  const [status, setStatus] = useState('checking')

  useEffect(() => {
    let active = true
    if (!auth?.token) return () => { active = false }

    api('/api/auth/me', { token: auth.token })
      .then(({ user }) => {
        if (!active) return
        if (user?.role === 'admin') setStatus('admin')
        else setStatus('forbidden')
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401) clearAuth()
        setStatus(error.status === 401 ? 'guest' : 'error')
      })

    return () => { active = false }
  }, [auth?.token])

  if (!auth?.token) return <Navigate to="/admin/login" replace />
  if (status === 'checking') {
    return <div className="flex min-h-screen items-center justify-center bg-bg text-sm text-muted">Verifying administrator access…</div>
  }
  if (status === 'guest') return <Navigate to="/admin/login" replace />
  if (status === 'forbidden') return <Navigate to="/" replace />
  if (status === 'error') return <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg px-4 text-center text-white"><p>Could not verify admin access. Check the backend connection.</p><a href="/admin/login" className="text-accent">Return to admin login</a></div>

  return <Outlet />
}
