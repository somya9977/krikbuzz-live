import { useEffect, useState } from 'react'
import { DEFAULT_MATCH_ID } from '../../lib/constants'
import { getAuth } from '../../lib/auth'
import { PageError, PageLoader } from '../../components/PageState'
import { api, useLiveMatch } from '../live/useLiveMatch'

const card = 'rounded-xl border border-border bg-surface'
const MEDALS = ['🥇', '🥈', '🥉']

const accuracy = (r) => (r.settled ? `${Math.round((r.correct / r.settled) * 100)}%` : '—')

export default function LeaderboardPage() {
  const id = DEFAULT_MATCH_ID
  const { match, leaderboard, connected, error } = useLiveMatch(id)
  const auth = getAuth()
  const [tab, setTab] = useState('all')
  const [current, setCurrent] = useState([])
  const [mine, setMine] = useState([])
  const cycle = match?.cycle

  // sirf abhi wale match ki ranking; over settle hone par dobara aati hai
  useEffect(() => {
    if (!cycle) return
    let active = true
    api(`/api/matches/${id}/leaderboard?cycle=${cycle}`)
      .then((rows) => active && setCurrent(rows))
      .catch(() => {})
    api(`/api/matches/${id}/predictions/me`, { token: auth.token })
      .then((rows) => active && setMine(rows))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [id, cycle, leaderboard])

  if (error) return <PageError message={error} />
  if (!match) return <PageLoader text="Loading leaderboard..." />

  const rows = tab === 'all' ? leaderboard : current
  const me = rows.find((r) => r.userId === auth.user.id)

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">🏆 Leaderboard</h1>
          <p className="text-xs text-muted">
            <span className={connected ? 'text-accent' : 'text-warn'}>● {connected ? 'Live' : 'Reconnecting...'}</span>
            {' '}• Har over ke baad update
          </p>
        </div>
        <div className="flex gap-1 rounded-lg bg-surface p-1">
          {[['all', 'All time'], ['current', 'This match']].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)} className={`rounded-md px-3 py-1.5 text-sm ${tab === key ? 'bg-surface-2 font-semibold' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Your rank', me ? `#${me.rank}` : '—'],
          ['Your points', me?.points ?? 0],
          ['Exact hits', me?.correct ?? 0],
          ['Accuracy', me ? accuracy(me) : '—'],
        ].map(([label, value]) => (
          <div key={label} className={`${card} p-4`}>
            <p className="text-xs text-muted">{label}</p>
            <p className="mt-1 text-2xl font-bold text-accent">{value}</p>
          </div>
        ))}
      </div>

      {rows.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {rows.slice(0, 3).map((r, i) => (
            <div key={r.userId} className={`${card} p-5 text-center ${i === 0 ? 'border-accent/60' : ''}`}>
              <p className="text-3xl">{MEDALS[i]}</p>
              <p className="mt-2 truncate font-bold">{r.name}</p>
              <p className="text-xl font-bold text-accent">{r.points} pts</p>
            </div>
          ))}
        </div>
      )}

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-muted">
            <tr>
              {['Rank', 'Player', 'Predictions', 'Exact', 'Accuracy', 'Points'].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className={`border-t border-border ${r.userId === auth.user.id ? 'bg-accent/10' : ''}`}>
                <td className="px-4 py-3">{r.rank}</td>
                <td className="px-4 py-3 font-semibold">{r.name}{r.userId === auth.user.id && ' (You)'}</td>
                <td className="px-4 py-3">{r.predictions}</td>
                <td className="px-4 py-3">{r.correct}</td>
                <td className="px-4 py-3">{accuracy(r)}</td>
                <td className="px-4 py-3 font-bold">{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-8 text-center text-sm text-muted">Abhi koi prediction nahi.</p>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${card} p-4`}>
          <h2 className="mb-2 font-bold">Your recent predictions</h2>
          {mine.slice(0, 5).map((p) => (
            <p key={p.id} className="flex justify-between gap-3 border-t border-border py-2 text-sm">
              <span>Innings {p.innings}, Over {p.over}: {p.bucket}</span>
              <span className="text-muted">
                {p.status === 'settled' ? `${p.actualRuns} runs • +${p.points}` : p.status}
              </span>
            </p>
          ))}
          {!mine.length && <p className="text-sm text-muted">Live page se prediction karein.</p>}
        </div>
        <div className={`${card} p-4 text-sm`}>
          <h2 className="mb-2 font-bold">Points kaise milte hain</h2>
          <p>Sahi range: <b className="text-accent">10 points</b></p>
          <p>Paas wali range: <b className="text-accent">3 points</b></p>
          <p>Baaki: 0 points</p>
          <p className="mt-2 text-xs text-muted">Ranges: 0-5, 6-10, 11+ runs. Over shuru hote hi prediction lock.</p>
        </div>
      </div>
    </div>
  )
}