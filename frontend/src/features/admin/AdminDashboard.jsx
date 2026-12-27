import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, CheckCircle2, CircleAlert, Clock3, LayoutDashboard, LogOut, RefreshCw, ShieldCheck, Swords, Zap } from 'lucide-react'
import { clearAuth, getAuth } from '../../lib/auth'
import { api } from '../live/useLiveMatch'

const tabs = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'matches', label: 'Match Monitor', icon: Swords },
  { id: 'simulator', label: 'Simulator', icon: Zap },
]

function StatCard({ label, value, detail, icon: Icon, tone = 'text-accent' }) {
  return <div className="dashboard-card p-5"><div className="flex items-center justify-between"><p className="text-sm text-muted">{label}</p><span className={`rounded-lg bg-white/5 p-2 ${tone}`}><Icon size={19} /></span></div><p className="mt-4 text-3xl font-bold">{value}</p><p className="mt-1 text-xs text-muted">{detail}</p></div>
}

function statusTone(status) {
  if (status === 'live') return 'bg-accent/15 text-accent'
  if (status === 'completed') return 'bg-white/10 text-muted'
  return 'bg-amber-400/10 text-amber-300'
}

function MatchList({ matches }) {
  if (!matches.length) return <div className="dashboard-card p-8 text-center text-sm text-muted">No matches returned by the backend.</div>
  return <div className="space-y-3">{matches.map((match) => {
    const teamNames = (match.teams || []).map((team) => team.shortName || team.name).filter(Boolean)
    const queue = Array.isArray(match.queue) ? match.queue : []
    return <article key={match.id} className="dashboard-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{match.title || match.id}</h3><span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${statusTone(match.status)}`}>{match.status || 'unknown'}</span></div><p className="mt-1 text-sm text-muted">{teamNames.join(' vs ') || 'Teams unavailable'} · ID: {match.id}</p><p className="mt-1 text-xs text-muted">{queue.length ? `${queue.length} queue entries` : `Last sequence: ${match.lastSeq ?? 0}`}</p></div>
      <div className="text-right"><p className="text-lg font-bold">{match.score?.runs ?? 0}/{match.score?.wickets ?? 0}</p><p className="text-xs text-muted">{match.score?.overs ?? '0.0'} overs</p></div>
    </article>
  })}</div>
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const auth = getAuth()
  const [tab, setTab] = useState('overview')
  const [health, setHealth] = useState(null)
  const [matches, setMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [simBusy, setSimBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [simMatchId, setSimMatchId] = useState('demo')
  const [simBalls, setSimBalls] = useState('1')

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const [healthData, matchData] = await Promise.all([api('/api/health'), api('/api/matches')])
      const list = Array.isArray(matchData) ? matchData : []
      setHealth(healthData)
      setMatches(list)
      if (!list.some((match) => match.id === simMatchId) && list[0]?.id) setSimMatchId(list[0].id)
    } catch (err) {
      setError(err.message || 'Unable to load admin data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [simMatchId])

  useEffect(() => {
    const task = Promise.resolve().then(() => loadData())
    return () => { void task }
  }, [loadData])

  async function runSimulation() {
    setSimBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await api(`/api/matches/${encodeURIComponent(simMatchId)}/simulate`, { body: { balls: Number(simBalls) }, token: auth?.token })
      setNotice(`Simulation successful: ${result.generated} delivery/deliveries generated. Latest sequence: ${result.lastSeq}.`)
      await loadData(true)
    } catch (err) {
      setError(err.message || 'Simulation request failed')
    } finally {
      setSimBusy(false)
    }
  }

  function logout() {
    clearAuth()
    navigate('/admin/login', { replace: true })
  }

  const liveCount = matches.filter((m) => m.status === 'live').length
  const queuedCount = matches.filter((m) => m.status !== 'live' && m.status !== 'completed').length
  const completedCount = matches.filter((m) => m.status === 'completed').length

  return <div className="min-h-screen bg-bg text-white md:flex">
    <aside className="dashboard-sidebar flex w-full shrink-0 flex-col border-b md:min-h-screen md:w-64 md:border-b-0 md:border-r">
      <div className="flex h-[76px] items-center gap-3 border-b border-border px-5"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-[#06251b]"><Activity size={22} /></div><div><p className="font-bold">Krikbuzz Live</p><p className="text-[10px] font-semibold uppercase tracking-widest text-accent">Admin Console</p></div></div>
      <nav className="flex gap-2 overflow-x-auto p-3 md:flex-1 md:flex-col md:gap-1 md:py-6">{tabs.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-3 text-left text-sm transition ${tab === id ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/5 hover:text-white'}`}><Icon size={18} />{label}</button>)}</nav>
      <div className="hidden border-t border-border p-4 md:block"><div className="mb-3 flex items-center gap-2 text-xs text-muted"><ShieldCheck size={15} className="text-accent" /> Signed in as admin</div><button onClick={() => navigate('/')} className="mb-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-white"><ArrowLeft size={16} /> User dashboard</button><button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10"><LogOut size={16} /> Sign out</button></div>
    </aside>

    <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
      <header className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Krikbuzz Live / Administration</p><h1 className="mt-2 text-2xl font-bold sm:text-3xl">{tabs.find((item) => item.id === tab)?.label}</h1><p className="mt-1 text-sm text-muted">Monitor your live cricket platform.</p></div><div className="flex items-center gap-2"><span className="hidden items-center gap-2 rounded-full border border-border px-3 py-2 text-xs text-muted sm:flex"><span className="h-2 w-2 rounded-full bg-accent" /> Admin session</span><button onClick={() => loadData(true)} disabled={refreshing} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-white/5 disabled:opacity-50"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh</button><button onClick={logout} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-danger hover:bg-danger/10"><LogOut size={15} /> <span className="hidden sm:inline">Sign out</span></button></div></header>
      {error && <div role="alert" className="mb-5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"><CircleAlert size={17} className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="mb-5 flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm text-accent"><CheckCircle2 size={17} className="mt-0.5 shrink-0" />{notice}</div>}
      {loading ? <div className="py-20 text-center text-sm text-muted">Loading admin data…</div> : <>
        {tab === 'overview' && <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Total matches" value={matches.length} detail="Matches returned by backend" icon={Swords} /><StatCard label="Live matches" value={liveCount} detail="Currently marked live" icon={Activity} /><StatCard label="Queued matches" value={queuedCount} detail="Waiting / scheduled" icon={Clock3} tone="text-amber-300" /><StatCard label="Completed" value={completedCount} detail="Finished matches" icon={CheckCircle2} tone="text-sky-300" /></div>
          <section className="dashboard-card mt-6 p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">System health</h2><span className={`rounded-full px-2.5 py-1 text-xs ${health?.status === 'ok' ? 'bg-accent/15 text-accent' : 'bg-amber-400/10 text-amber-300'}`}>{health?.status || 'Unknown'}</span></div><div className="grid gap-4 sm:grid-cols-3"><div><p className="text-xs text-muted">Database</p><p className="mt-1 font-semibold">{health?.db || 'Unknown'}</p></div><div><p className="text-xs text-muted">Live fans</p><p className="mt-1 font-semibold">{health?.liveFans ?? '—'}</p></div><div><p className="text-xs text-muted">Server uptime</p><p className="mt-1 font-semibold">{health?.uptimeSeconds != null ? `${Math.floor(health.uptimeSeconds / 60)} min` : '—'}</p></div></div></section>
          <section className="mt-6"><div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Match overview</h2><button onClick={() => setTab('matches')} className="text-sm text-accent hover:underline">View all</button></div><MatchList matches={matches.slice(0, 4)} /></section>
        </>}
        {tab === 'matches' && <section><div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">Match monitor</h2><p className="mt-1 text-sm text-muted">Live status and queue information from the backend.</p></div><span className="text-xs text-muted">{matches.length} matches</span></div><MatchList matches={matches} /></section>}
        {tab === 'simulator' && <section className="dashboard-card max-w-2xl p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-accent/15 p-3 text-accent"><Zap size={22} /></span><div><h2 className="font-semibold">Match simulator controls</h2><p className="text-sm text-muted">Generate deliveries using the protected admin API.</p></div></div><div className="mt-6 space-y-4"><label className="block text-sm font-medium">Select match<select value={simMatchId} onChange={(e) => setSimMatchId(e.target.value)} className="mt-2 w-full rounded-lg border border-border bg-bg px-3 py-3 outline-none focus:border-accent">{matches.map((match) => <option key={match.id} value={match.id}>{match.title || match.id} ({match.id})</option>)}</select></label><label className="block text-sm font-medium">Number of deliveries<select value={simBalls} onChange={(e) => setSimBalls(e.target.value)} className="mt-2 w-full rounded-lg border border-border bg-bg px-3 py-3 outline-none focus:border-accent"><option value="1">1 delivery</option><option value="3">3 deliveries</option><option value="6">6 deliveries</option><option value="12">12 deliveries</option></select></label><div className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs leading-5 text-amber-200">This action adds deliveries to the selected match and broadcasts them to connected viewers. Use carefully on a live match.</div><button disabled={simBusy || !simMatchId} onClick={runSimulation} className="btn-primary flex w-full items-center justify-center gap-2 py-3 disabled:opacity-50">{simBusy ? 'Generating…' : <><Zap size={17} /> Generate deliveries</>}</button></div></section>}
      </>}
      <footer className="mt-10 border-t border-border pt-4 text-xs text-muted">Krikbuzz Live Admin Console · Admin actions are verified by the backend.</footer>
    </main>
  </div>
}
