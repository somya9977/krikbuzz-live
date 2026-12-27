import { useState } from 'react'
import { Navigate, useNavigate, Link } from 'react-router-dom'
import { Activity, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { API_URL } from '../../lib/constants'
import { getAuth, saveAuth } from '../../lib/auth'
import { api } from '../live/useLiveMatch'

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const existing = getAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (existing?.user?.role === 'admin') return <Navigate to="/admin" replace />

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api('/api/auth/login', { body: form })
      if (data?.user?.role !== 'admin') {
        setError('This account does not have administrator access.')
        setBusy(false)
        return
      }
      saveAuth(data)
      navigate('/admin', { replace: true })
    } catch (err) {
      setError(err instanceof TypeError ? `Cannot connect to server (${API_URL})` : err.message)
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4 py-10 text-white">
      <section className="dashboard-card w-full max-w-md p-7 sm:p-9">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
          <ShieldCheck size={29} />
        </div>
        <div className="text-center">
          <div className="mb-2 flex items-center justify-center gap-2 text-sm font-semibold text-accent">
            <Activity size={17} /> KRIKBUZZ LIVE
          </div>
          <h1 className="text-2xl font-bold">Administrator Login</h1>
          <p className="mt-2 text-sm text-muted">Sign in with your authorized admin account.</p>
        </div>

        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block text-sm font-medium">
            Email address
            <span className="mt-2 flex items-center gap-3 rounded-lg border border-border bg-bg px-3">
              <Mail size={17} className="text-muted" />
              <input
                type="email"
                required
                autoComplete="username"
                value={form.email}
                onChange={(e) => setForm((old) => ({ ...old, email: e.target.value }))}
                placeholder="admin@example.com"
                className="w-full bg-transparent py-3 outline-none"
              />
            </span>
          </label>
          <label className="block text-sm font-medium">
            Password
            <span className="mt-2 flex items-center gap-3 rounded-lg border border-border bg-bg px-3">
              <Lock size={17} className="text-muted" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm((old) => ({ ...old, password: e.target.value }))}
                placeholder="Admin password"
                className="w-full bg-transparent py-3 outline-none"
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="text-muted">
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>

          {error && <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

          <button disabled={busy} className="btn-primary w-full py-3 text-sm disabled:opacity-50">
            {busy ? 'Verifying access…' : 'Sign in to Admin Panel'}
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-muted">
          Admin access is restricted to accounts assigned the admin role.
        </p>
        <Link to="/" className="mt-5 block text-center text-sm text-accent hover:underline">Back to Krikbuzz Live</Link>
      </section>
    </main>
  )
}
