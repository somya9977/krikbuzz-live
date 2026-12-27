import { useEffect, useState } from 'react'
import { Send, Sparkles } from 'lucide-react'
import { api } from './useLiveMatch'
import { card } from './ScorePanel'

const input = 'w-full min-w-0 rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'
const button = 'btn-primary px-4 py-2 text-sm disabled:opacity-50'

export function LoginBox({ onLogin }) {
  const [signup, setSignup] = useState(true)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setError('')
    const { name, email, password } = form
    try {
      const data = await api(`/api/auth/${signup ? 'signup' : 'login'}`, {
        body: signup ? { name, email, password } : { email, password },
      })
      onLogin(data)
    } catch (err) {
      setError(err.message)
    }
  }

  const field = (key, type, placeholder) => (
    <input
      className={input}
      type={type}
      placeholder={placeholder}
      required
      value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
    />
  )

  return (
    <form onSubmit={submit} className={`${card} space-y-2`}>
      <p className="text-sm font-bold">Predict aur chat ke liye {signup ? 'sign up' : 'login'} karein</p>
      {signup && field('name', 'text', 'Name')}
      {field('email', 'email', 'Email')}
      {field('password', 'password', 'Password (6+ characters)')}
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        <button className={button}>{signup ? 'Sign up' : 'Login'}</button>
        <button type="button" onClick={() => setSignup(!signup)} className="text-xs text-accent">
          {signup ? 'Account hai? Login' : 'Naya account banayein'}
        </button>
      </div>
    </form>
  )
}

export function Prediction({ id, match, balls, allBalls, leaderboard, token, onExpired }) {
  const [bucket, setBucket] = useState('6-10')
  const [mine, setMine] = useState([])
  const [note, setNote] = useState('')

  // Agla open over: innings khatam hua to naye innings/match ka over 1,
  // warna aakhri ball ke over ke baad wala over
  const last = allBalls.at(-1)
  let win = { cycle: match.cycle, innings: match.innings, over: (balls.at(-1)?.over ?? 0) + 1 }
  if (last?.inningsEnd) {
    win = last.matchEnd
      ? { cycle: last.cycle + 1, innings: 1, over: 1 }
      : { cycle: last.cycle, innings: last.innings + 1, over: 1 }
  }
  const over = win.over
  const closed = over > match.maxOvers
  const saved = mine.find((p) => p.cycle === win.cycle && p.innings === win.innings && p.over === over)
  const settled = mine.find((p) => p.status === 'settled')

  useEffect(() => {
    if (!token) return
    api(`/api/matches/${id}/predictions/me`, { token })
      .then(setMine)
      .catch((err) => err.status === 401 && onExpired())
  }, [id, token, leaderboard])

  async function submit() {
    setNote('')
    try {
      const { prediction } = await api(`/api/matches/${id}/predictions`, { token, body: { over, bucket } })
      setMine((old) => [prediction, ...old])
    } catch (err) {
      if (err.status === 401) onExpired()
      setNote(err.message)
    }
  }

  return (
    <section className={card}>
      <p className="text-xs font-bold uppercase text-muted">Over prediction</p>
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="font-bold">{closed ? 'Innings ke overs band' : `Over ${over} Prediction`}</h2>
        <span className="text-xs text-muted">Over shuru hote hi lock</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {['0-5', '6-10', '11+'].map((b) => (
          <button
            key={b}
            onClick={() => setBucket(b)}
            className={`rounded-lg border py-2 text-sm ${bucket === b ? 'border-accent bg-accent/10' : 'border-border'}`}
          >
            {b} runs
          </button>
        ))}
      </div>
      {settled && (
        <p className="mt-3 text-xs text-muted">
          Over {settled.over}: {settled.actualRuns} runs, aapko <b className="text-accent">+{settled.points} pts</b>
        </p>
      )}
      <button onClick={submit} disabled={!token || closed || Boolean(saved)} className={`${button} mt-3 w-full`}>
        {saved ? `Submitted: ${saved.bucket}` : token ? 'Submit Prediction' : 'Login to predict'}
      </button>
      {note && <p className="mt-2 text-xs text-warn">{note}</p>}
    </section>
  )
}

export function Leaderboard({ rows, userId }) {
  return (
    <section className={card}>
      <h2 className="mb-2 font-bold">Match Predictor Leaderboard</h2>
      {rows.slice(0, 5).map((r) => (
        <p key={r.userId} className={`flex justify-between rounded-md px-2 py-2 text-sm ${r.userId === userId ? 'bg-accent/10' : ''}`}>
          <span>{r.rank}. {r.name}{r.userId === userId && ' (You)'}</span>
          <b>{r.points} pts</b>
        </p>
      ))}
      {!rows.length && <p className="text-sm text-muted">Abhi koi prediction nahi.</p>}
    </section>
  )
}

export function FanChat({ id, messages, onSent, token, onExpired }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    setSending(true)
    setError('')
    try {
      const { message } = await api(`/api/matches/${id}/chat`, { token, body: { message: text } })
      onSent(message)
      setText('')
    } catch (err) {
      if (err.status === 401) onExpired()
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={`${card} flex flex-col`}>
      <h2 className="mb-2 font-bold">Match Fan Chat</h2>
      {/* column-reverse: naya message hamesha neeche dikhta rahe */}
      <div className="flex h-52 flex-col-reverse overflow-y-auto">
        {[...messages].reverse().map((m) => (
          <div key={m.id} className="py-1.5 text-sm">
            <p className="font-bold">
              {m.name}{' '}
              <span className="text-xs font-normal text-muted">
                {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </p>
            <p className="break-words text-muted">{m.text}</p>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          className={input}
          value={text}
          maxLength={300}
          disabled={!token}
          placeholder={token ? 'Type a message...' : 'Login to chat'}
          onChange={(e) => setText(e.target.value)}
        />
        <button className={button} disabled={!token || sending} aria-label="Send">
          <Send size={16} />
        </button>
      </form>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </section>
  )
}

export function AskAI({ id, token }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)

  async function ask(e) {
    e.preventDefault()
    if (question.trim().length < 2) return
    setBusy(true)
    try {
      const data = await api(`/api/matches/${id}/ask`, { token, body: { question } })
      setAnswer(data.answer)
    } catch (err) {
      setAnswer(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={card}>
      <h2 className="mb-2 flex items-center gap-2 font-bold"><Sparkles size={18} className="text-accent" /> Ask Match AI</h2>
      <form onSubmit={ask} className="flex gap-2">
        <input className={input} value={question} maxLength={300} placeholder="Ask anything about this match..." onChange={(e) => setQuestion(e.target.value)} />
        <button className={button} disabled={busy}>{busy ? '...' : 'Ask'}</button>
      </form>
      {answer && <p className="mt-3 text-sm text-muted">{answer}</p>}
    </section>
  )
}