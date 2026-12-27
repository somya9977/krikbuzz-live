import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Send } from 'lucide-react'
import { DEFAULT_MATCH_ID } from '../../lib/constants'
import { clearAuth, getAuth } from '../../lib/auth'
import { PageError, PageLoader } from '../../components/PageState'
import { api, useLiveMatch } from '../live/useLiveMatch'
import { getStats } from '../live/ScorePanel'

const panel = 'flex min-h-0 flex-col rounded-xl border border-border bg-surface'
const heading = 'border-b border-border px-4 py-3 text-xs font-bold uppercase'
const COLORS = ['bg-rose-500/30', 'bg-sky-500/30', 'bg-amber-500/30', 'bg-violet-500/30', 'bg-emerald-500/30']

// har naam ka apna fixed rang
const colorFor = (name) => COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length]

function Avatar({ name }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${colorFor(name)}`}>
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

const ballText = (b) =>
  b.wicket ? 'W' : b.extraType === 'wide' ? `${b.runs}Wd` : b.extraType === 'noball' ? `${b.runs}Nb` : b.runs

export default function ChatPage() {
  const id = DEFAULT_MATCH_ID
  const { match, balls, chat, addChat, leaderboard, connected, error } = useLiveMatch(id)
  const navigate = useNavigate()
  const auth = getAuth()
  const [text, setText] = useState('')
  const [sendError, setSendError] = useState('')
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const [online, setOnline] = useState(null)

  useEffect(() => {
    const load = () => api('/api/health').then((h) => setOnline(h.liveFans)).catch(() => {})
    load()
    const timer = setInterval(load, 10000)
    return () => clearInterval(timer)
  }, [])

  if (error) return <PageError message={error} />
  if (!match) return <PageLoader text="Loading chat..." />

  const teams = match.teams
  const team = teams[match.battingIndex] ?? teams.find((t) => t.name === match.battingTeam) ?? teams[0]
  const title = teams.map((t) => t.name).join(' vs ')
  const { score } = match
  const inningsBalls = balls.filter((b) => b.cycle === match.cycle && b.innings === match.innings)
  const stats = getStats(inningsBalls)
  const upcoming = (match.queue ?? []).filter((pair) =>
    pair.map((t) => t.name).join(' ').toLowerCase().includes(search.toLowerCase())
  )

  async function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    setSending(true)
    setSendError('')
    try {
      const { message } = await api(`/api/matches/${id}/chat`, { token: auth.token, body: { message: text } })
      addChat(message)
      setText('')
    } catch (err) {
      if (err.status === 401) {
        clearAuth()
        navigate('/auth', { replace: true })
        return
      }
      setSendError(err.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid gap-4 lg:h-[calc(100vh-132px)] lg:grid-cols-[240px_1fr] xl:grid-cols-[260px_1fr_280px]">
      {/* ROOMS */}
      <aside className={`${panel} order-2 lg:order-none`}>
        <h2 className={heading}>Chat rooms</h2>
        <div className="min-h-0 space-y-3 overflow-y-auto p-3">
          <label className="flex items-center gap-2 rounded-lg border border-border bg-bg px-3">
            <Search size={15} className="text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search teams..." className="w-full min-w-0 bg-transparent py-2 text-sm outline-none" />
          </label>
          <p className="text-[11px] font-bold uppercase text-muted">Live match room</p>
          <div className="rounded-lg bg-accent/10 p-3">
            <p className="text-sm font-bold">🔥 {title}</p>
            <p className="text-xs text-accent">Live now</p>
          </div>
          <p className="text-[11px] font-bold uppercase text-muted">Up next</p>
          {upcoming.map((pair) => (
            <div key={pair[0].name} className="p-3 opacity-60">
              <p className="text-sm font-semibold">🏏 {pair[0].name} vs {pair[1].name}</p>
              <p className="text-xs text-muted">Match shuru hone par</p>
            </div>
          ))}
        </div>
      </aside>

      {/* MESSAGES */}
      <section className={`${panel} h-[75vh] lg:h-auto`}>
        <div className="border-b border-border px-4 py-3">
          <h1 className="font-bold">🔥 {title} • Live Fan Chat</h1>
          <p className="text-xs text-muted">
            <span className={connected ? 'text-accent' : 'text-warn'}>● {connected ? 'Connected' : 'Reconnecting...'}</span>
            {online != null && ` • ${online} live connections`}
          </p>
        </div>

        <div className="mx-3 mt-3 rounded-lg border border-border bg-surface-2 p-3">
          <p className="text-sm">
            <b>{team.name} {score.runs}/{score.wickets} ({score.overs} ov)</b>
            {score.runsNeeded != null && <span className="text-muted"> • Need {score.runsNeeded} off {score.ballsRemaining} balls</span>}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {inningsBalls.slice(-6).map((b) => (
              <span key={b.seq} className={`rounded px-2 py-0.5 text-xs font-bold ${b.wicket ? 'bg-danger' : b.runsBat === 4 || b.runsBat === 6 ? 'bg-accent text-bg' : 'bg-bg'}`}>
                {ballText(b)}
              </span>
            ))}
          </div>
        </div>

        {/* column-reverse: naya message hamesha neeche dikhta rahe */}
        <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto px-4 py-2">
          {[...chat].reverse().map((m) => (
            <div key={m.id} className="flex gap-3 py-2">
              <Avatar name={m.name} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-bold">
                  {m.name}
                  {m.userId === auth.user.id && <span className="rounded bg-accent/15 px-1.5 text-[10px] text-accent">You</span>}
                  {leaderboard[0]?.userId === m.userId && leaderboard[0].points > 0 && (
                    <span className="rounded bg-warn/15 px-1.5 text-[10px] text-warn">Top Predictor</span>
                  )}
                  <span className="ml-auto text-xs font-normal text-muted">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </p>
                <p className="break-words text-sm text-slate-300">{m.text}</p>
              </div>
            </div>
          ))}
          {!chat.length && <p className="py-8 text-center text-sm text-muted">Pehla message aap bhejiye.</p>}
        </div>

        <div className="border-t border-border p-3">
          {sendError && <p role="alert" className="mb-2 text-xs text-danger">{sendError}</p>}
          <form onSubmit={send} className="flex gap-2">
            <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Type your message..." className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent" />
            <button disabled={sending || !text.trim()} className="btn-primary flex items-center gap-2 px-4 text-sm disabled:opacity-50">
              <Send size={15} /> {sending ? '...' : 'Send'}
            </button>
          </form>
        </div>
      </section>

      {/* ROOM INFO */}
      <aside className={`${panel} order-3 lg:col-span-2 xl:col-span-1`}>
        <h2 className={heading}>Room info</h2>
        <div className="min-h-0 space-y-4 overflow-y-auto p-3">
          <div className="rounded-lg border border-border bg-surface-2 p-3 text-sm">
            <p className="font-bold">{team.name} {score.runs}/{score.wickets}</p>
            <p className="text-xs text-muted">RR: {score.runRate}{score.requiredRate != null && ` • RRR: ${score.requiredRate}`}</p>
            {stats && (
              <div className="mt-2 space-y-1 border-t border-border pt-2">
                {stats.batters.map((p) => (
                  <p key={p.name} className="flex justify-between gap-2"><span>{p.name}</span><span>{p.runs}* ({p.balls})</span></p>
                ))}
                <p className="flex justify-between gap-2 text-muted">
                  <span>{stats.bowler.name}</span>
                  <span>{stats.bowler.overs}-{stats.bowler.runs}-{stats.bowler.wickets}</span>
                </p>
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-[11px] font-bold uppercase text-muted">Top predictors</p>
            {leaderboard.slice(0, 3).map((r, i) => (
              <p key={r.userId} className="flex justify-between gap-2 py-1.5 text-sm">
                <span>{['🏆', '🥈', '🥉'][i]} {r.name}</span>
                <b>{r.points} pts</b>
              </p>
            ))}
            {!leaderboard.length && <p className="text-xs text-muted">Abhi koi prediction nahi.</p>}
          </div>

          <div className="border-t border-border pt-3">
            <p className="text-sm font-bold">Rules</p>
            <p className="text-xs text-muted">Keep it civil • No spamming (10 second mein max 5 message) • Have fun!</p>
          </div>
        </div>
      </aside>
    </div>
  )
}