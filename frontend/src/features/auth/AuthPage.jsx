import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, MessageCircle, Radio, Sparkles, Trophy, User } from 'lucide-react'
import { API_URL } from '../../lib/constants'
import { getAuth, saveAuth } from '../../lib/auth'
import { api } from '../live/useLiveMatch'

const FEATURES = [
  { icon: Radio, title: 'Live ball-by-ball', text: 'Score aur commentary bina refresh ke' },
  { icon: Trophy, title: 'Predict & win', text: 'Har over predict karein, leaderboard chadhein' },
  { icon: MessageCircle, title: 'Fan chat', text: 'Match ke saath doston se baat karein' },
  { icon: Sparkles, title: 'Ask AI', text: 'Match ke bare mein kuch bhi puchhein' },
]

function Field({ label, icon: Icon, children, ...props }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-bg px-3 focus-within:border-accent">
        <Icon size={17} className="shrink-0 text-muted" />
        <input {...props} required className="w-full min-w-0 bg-transparent py-3 text-sm outline-none" />
        {children}
      </span>
    </label>
  )
}

export default function AuthPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'

  if (getAuth()) return <Navigate to="/" replace />

  const bind = (key) => ({
    value: form[key],
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  })

  function switchMode() {
    setMode(signup ? 'login' : 'signup')
    setError('')
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { name, email, password } = form
    try {
      const data = await api(`/api/auth/${mode}`, {
        body: signup ? { name, email, password } : { email, password },
      })
      saveAuth(data)
      navigate(data.user?.role === 'admin' ? '/admin' : '/', { replace: true })
    } catch (err) {
      // fetch khud fail ho to TypeError aata hai: server tak request pahunchi hi nahi
      setError(err instanceof TypeError ? `Server se connect nahi ho paya (${API_URL})` : err.message)
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen bg-bg text-white lg:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-border bg-gradient-to-br from-accent/20 via-surface to-bg p-12 lg:flex">
        <div className="flex items-center gap-2 text-xl font-bold">
          <Radio className="text-accent" /> Krikbuzz Live
        </div>
        <div>
          <h2 className="max-w-md text-4xl font-bold leading-tight">
            Har ball, <span className="text-accent">live</span>. Har over, aapki prediction.
          </h2>
          <ul className="mt-8 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-center gap-4">
                <span className="rounded-lg bg-accent/15 p-2.5 text-accent"><Icon size={20} /></span>
                <span>
                  <b className="block text-sm">{title}</b>
                  <span className="text-sm text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted">Demo matches with fictional teams</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 text-lg font-bold lg:hidden">
            <Radio className="text-accent" /> Krikbuzz Live
          </div>
          <h1 className="text-2xl font-bold">{signup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-1 text-sm text-muted">
            {signup ? 'Fan community join karein' : 'Match dekhne ke liye login karein'}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {signup && (
              <Field label="Name" icon={User} placeholder="Aapka naam" minLength={2} maxLength={40} {...bind('name')} />
            )}
            <Field label="Email" icon={Mail} type="email" placeholder="you@example.com" autoComplete="email" {...bind('email')} />
            <Field
              label="Password"
              icon={Lock}
              type={show ? 'text' : 'password'}
              placeholder={signup ? 'Kam se kam 6 characters' : 'Password'}
              minLength={signup ? 6 : 1}
              autoComplete={signup ? 'new-password' : 'current-password'}
              {...bind('password')}
            >
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="text-muted">
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </Field>

            {error && (
              <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}

            <button disabled={busy} className="btn-primary w-full py-3 text-sm disabled:opacity-50">
              {busy ? 'Please wait...' : signup ? 'Create account' : 'Login'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {signup ? 'Pehle se account hai?' : 'Naye ho?'}{' '}
            <button type="button" onClick={switchMode} className="font-semibold text-accent">
              {signup ? 'Login' : 'Create account'}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}