import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { DEFAULT_MATCH_ID } from '../../lib/constants'
import { clearAuth, getAuth } from '../../lib/auth'
import { PageLoader } from '../../components/PageState'
import { api } from '../live/useLiveMatch'

const card = 'rounded-xl border border-border bg-surface p-5'
const label = 'text-xs uppercase text-muted'
const PAGE = 5

// won = sahi range (10 pts), close = paas wali range (3 pts)
function resultOf(p) {
  if (p.status !== 'settled') return p.status
  if (p.points >= 10) return 'won'
  return p.points > 0 ? 'close' : 'lost'
}

const STYLES = {
  won: 'bg-accent/15 text-accent',
  close: 'bg-sky-500/15 text-sky-300',
  lost: 'bg-danger/15 text-danger',
  pending: 'bg-warn/15 text-warn',
  void: 'bg-surface-2 text-muted',
}

const FILTERS = {
  All: () => true,
  Won: (p) => ['won', 'close'].includes(resultOf(p)),
  Pending: (p) => resultOf(p) === 'pending',
  Lost: (p) => resultOf(p) === 'lost',
}

// sabse nayi settled predictions se lagataar kitne exact hits
function streakOf(list) {
  const settled = list.filter((p) => p.status === 'settled')
  const miss = settled.findIndex((p) => p.points < 10)
  return miss === -1 ? settled.length : miss
}

export default function ProfilePage() {
  const navigate = useNavigate()
  const { user, token } = getAuth()
  const [predictions, setPredictions] = useState([])
  const [me, setMe] = useState(null)
  const [filter, setFilter] = useState('All')
  const [visible, setVisible] = useState(PAGE)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  function logout() {
    clearAuth()
    navigate('/auth', { replace: true })
  }

  useEffect(() => {
    let active = true
    const base = `/api/matches/${DEFAULT_MATCH_ID}`

    async function load() {
      try {
        const [mine, board] = await Promise.all([
          api(`${base}/predictions/me`, { token }),
          api(`${base}/leaderboard?limit=200`),
        ])
        if (!active) return
        setPredictions(mine)
        setMe(board.find((r) => r.userId === user.id) ?? null)
        setError('')
      } catch (err) {
        if (!active) return
        if (err.status === 401) logout()
        else setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    const timer = setInterval(load, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [token])

  const points = me?.points ?? 0
  const placed = me?.predictions ?? 0
  const correct = me?.correct ?? 0
  const accuracy = me?.settled ? `${Math.round((correct / me.settled) * 100)}%` : '—'
  const rank = me ? `#${me.rank}` : '—'
  const streak = streakOf(predictions)
  const rows = predictions.filter(FILTERS[filter])

  const badges = [
    { icon: '⏱️', name: 'Early Bird', hint: 'Pehli prediction', done: placed >= 1 },
    { icon: '🎯', name: 'Sharp Predictor', hint: '3 exact hits', done: correct >= 3 },
    { icon: '🔥', name: 'Streak Master', hint: '3 lagataar exact', done: streak >= 3 },
    { icon: '🏟️', name: 'Match Day Veteran', hint: '25 predictions', done: placed >= 25 },
    { icon: '⭐', name: 'Point Hunter', hint: '100 points', done: points >= 100 },
    { icon: '💯', name: 'Centurion', hint: '100 predictions', done: placed >= 100 },
  ]

  // load hone se pehle 0 points na dikhein
  if (loading) return <PageLoader text="Loading profile..." />

  return (
    <div className="mx-auto grid max-w-[1500px] items-start gap-4 lg:grid-cols-[300px_1fr]">
      <div className="space-y-4">
        <section className={`${card} text-center`}>
          <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-4 border-accent bg-accent/15 text-4xl font-bold">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <h1 className="mt-3 text-xl font-bold">{user.name}</h1>
          <p className="break-words text-xs text-muted">{user.email}</p>
          <div className="my-4 grid grid-cols-3 gap-2 border-y border-border py-3">
            {[[points, 'Total points'], [rank, 'Rank'], [accuracy, 'Accuracy']].map(([value, name]) => (
              <div key={name}>
                <p className="font-bold">{value}</p>
                <p className="text-[11px] text-muted">{name}</p>
              </div>
            ))}
          </div>
          <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-lg border border-danger/50 bg-danger/10 py-2 text-sm text-danger">
            <LogOut size={15} /> Log Out
          </button>
        </section>

        <section className={card}>
          <h2 className={label}>Badges ({badges.filter((b) => b.done).length}/{badges.length})</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {badges.map((b) => (
              <div key={b.name} className={`flex items-center gap-2 ${b.done ? '' : 'opacity-40 grayscale'}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2">{b.icon}</span>
                <span className="min-w-0">
                  <b className="block text-xs">{b.name}</b>
                  <span className="text-[10px] text-muted">{b.hint}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="min-w-0 space-y-4">
        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            ['Predictions placed', placed],
            ['Correct predictions', correct],
            ['Accuracy', accuracy],
            ['Current streak', `${streak}x 🔥`],
          ].map(([name, value]) => (
            <div key={name} className={card}>
              <p className="text-xs text-muted">{name}</p>
              <p className="mt-2 text-2xl font-bold">{value}</p>
            </div>
          ))}
        </div>

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">Prediction History</h2>
            <div className="flex gap-1 rounded-lg border border-border p-1">
              {Object.keys(FILTERS).map((name) => (
                <button
                  key={name}
                  onClick={() => {
                    setFilter(name)
                    setVisible(PAGE)
                  }}
                  className={`rounded-md px-3 py-1 text-xs ${filter === name ? 'bg-surface-2' : 'text-muted'}`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs text-muted">
                <tr>
                  {['Match', 'Selected', 'Status', 'Points'].map((h) => (
                    <th key={h} className="px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, visible).map((p) => {
                  const result = resultOf(p)
                  return (
                    <tr key={p.id} className="border-t border-border">
                      <td className="px-3 py-3">Match {p.cycle} • Innings {p.innings} • Over {p.over}</td>
                      <td className="whitespace-nowrap px-3 py-3">{p.bucket} runs</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className={`rounded px-2 py-1 text-[11px] font-bold uppercase ${STYLES[result]}`}>
                          {result}{p.status === 'settled' && ` (${p.actualRuns} runs)`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">{p.status === 'settled' ? `+${p.points}` : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {!rows.length && <p className="py-6 text-center text-sm text-muted">Koi prediction nahi.</p>}
          {rows.length > visible && (
            <button onClick={() => setVisible(visible + PAGE)} className="mt-3 w-full text-sm text-accent">
              View more →
            </button>
          )}
        </section>

        <section className={card}>
          <h2 className="font-bold">Account Information</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {[['Name', user.name], ['Email', user.email], ['Role', user.role]].map(([name, value]) => (
              <div key={name}>
                <p className="text-xs text-muted">{name}</p>
                <p className="mt-1 break-words rounded-lg border border-border bg-bg px-3 py-2 text-sm">{value}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}