import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Trophy,
  MessageCircle,
  Clock3,
  Wifi,
  WifiOff,
  RefreshCw,
  Radio,
} from 'lucide-react'
import { API_URL } from '../../../lib/constants'
import { PageLoader } from '../../../components/PageState'

const MATCH_ID = 'demo'
const MAX_RECENT_BALLS = 6

async function api(path) {
  const response = await fetch(`${API_URL}${path}`)

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`)
  }

  return response.json()
}

function Card({ children, className = '' }) {
  return (
    <section className={`rounded-xl border border-border bg-surface ${className}`}>
      {children}
    </section>
  )
}

function SectionHeading({ title, subtitle, action }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wide text-white">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-xs text-muted">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  )
}

function Loading({ text }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
      <RefreshCw size={15} className="animate-spin" />
      {text}
    </div>
  )
}

function Empty({ text }) {
  return (
    <div className="py-7 text-center text-sm text-muted">
      {text}
    </div>
  )
}

function MatchStatus({ status }) {
  const live = status === 'live'

  return (
    <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${
      live
        ? 'bg-accent/15 text-accent'
        : 'bg-surface-2 text-muted'
    }`}>
      {status || 'Unknown'}
    </span>
  )
}

function getBallLabel(ball) {
  if (ball.wicket) return 'W'
  if (ball.extraType === 'wide') return `${ball.runs}Wd`
  if (ball.extraType === 'noball') return `${ball.runs}Nb`
  return String(ball.runs ?? 0)
}

function getBallColor(ball) {
  if (ball.wicket) return 'bg-red-500/15 text-red-400'
  if (ball.runs === 4 || ball.runs === 6) {
    return 'bg-accent/15 text-accent'
  }
  return 'bg-surface-2 text-white'
}

export default function HomePage() {
  const [matches, setMatches] = useState([])
  const [health, setHealth] = useState(null)
  const [balls, setBalls] = useState([])
  const [leaderboard, setLeaderboard] = useState([])
  const [chat, setChat] = useState([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [socketConnected, setSocketConnected] = useState(false)

  const lastSeqRef = useRef(0)
  const wsRef = useRef(null)

  // -----------------------------------------
  // 1. INITIAL DATA FROM REST APIs
  // -----------------------------------------

  useEffect(() => {
    let active = true

    async function loadHome() {
      setLoading(true)
      setError('')

      try {
        const [matchResult, healthResult] = await Promise.all([
          api('/api/matches'),
          api('/api/health'),
        ])

        if (!active) return

        const matchList = Array.isArray(matchResult)
          ? matchResult
          : []

        setMatches(matchList)
        setHealth(healthResult)

        const featured =
          matchList.find((match) => match.status === 'live') ||
          matchList[0]

        if (!featured) return

        const [ballResult, leaderboardResult, chatResult] =
          await Promise.allSettled([
            api(
              `/api/matches/${featured.id}/balls?since=${Math.max(
                0,
                (featured.lastSeq || 0) - MAX_RECENT_BALLS
              )}`
            ),
            api(`/api/matches/${featured.id}/leaderboard?limit=5`),
            api(`/api/matches/${featured.id}/chat?limit=5`),
          ])

        if (!active) return

        const ballData =
          ballResult.status === 'fulfilled' &&
          Array.isArray(ballResult.value?.balls)
            ? ballResult.value.balls
            : []

        const newestSeq = Math.max(
          0,
          ...ballData.map((ball) => ball.seq || 0)
        )

        // Use match list lastSeq as well, so reconnect begins
        // after the newest sequence known from the initial snapshot.
        lastSeqRef.current = Math.max(
          newestSeq,
          featured.lastSeq || 0
        )

        setBalls(
          ballData
            .slice(-MAX_RECENT_BALLS)
            .reverse()
        )

        setLeaderboard(
          leaderboardResult.status === 'fulfilled' &&
          Array.isArray(leaderboardResult.value)
            ? leaderboardResult.value.slice(0, 5)
            : []
        )

        setChat(
          chatResult.status === 'fulfilled' &&
          Array.isArray(chatResult.value)
            ? chatResult.value.slice(-5).reverse()
            : []
        )
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load dashboard')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadHome()

    return () => {
      active = false
    }
  }, [])

  // -----------------------------------------
  // 2. FEATURED MATCH
  // -----------------------------------------

  const featured =
    matches.find((match) => match.status === 'live') ||
    matches[0]

  const featuredId = featured?.id

  // -----------------------------------------
  // 3. LIVE WEBSOCKET CONNECTION
  // -----------------------------------------

  useEffect(() => {
    if (!featuredId || loading) return

    let disposed = false
    let reconnectTimer = null
    let retryDelay = 1000
    let ws = null

    function connect() {
      if (disposed) return

      const base = new URL(API_URL)

      const protocol =
        base.protocol === 'https:' ? 'wss:' : 'ws:'

      const wsUrl =
        `${protocol}//${base.host}/ws` +
        `?matchId=${encodeURIComponent(featuredId)}` +
        `&since=${lastSeqRef.current}`

      ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        if (disposed) return

        setSocketConnected(true)
        retryDelay = 1000
      }

      ws.onmessage = (event) => {
        let message

        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }

        // New delivery
        if (message.type === 'ball') {
          const seq = Number(message.seq)

          if (!Number.isFinite(seq) || seq <= lastSeqRef.current) {
            return
          }

          lastSeqRef.current = seq

          setBalls((previous) => {
            const updated = [
              message,
              ...previous.filter((ball) => ball.seq !== seq),
            ]

            return updated
              .sort((a, b) => b.seq - a.seq)
              .slice(0, MAX_RECENT_BALLS)
          })

          // The backend stores complete score snapshot on every ball.
          if (message.score) {
            setMatches((previous) =>
              previous.map((match) =>
                match.id === featuredId
                  ? {
                      ...match,
                      score: message.score,
                      lastSeq: seq,
                      innings: message.innings ?? match.innings,
                      // ball event me battingTeam index (0/1) hota hai, naam nahi
                      battingIndex: message.battingTeam,
                      cycle: message.cycle ?? match.cycle,
                      lastResult: message.matchEnd
                        ? message.result
                        : match.lastResult,
                    }
                  : match
              )
            )
          }
        }

        // Updated AI commentary
        if (message.type === 'commentary') {
          setBalls((previous) =>
            previous.map((ball) =>
              ball.seq === message.ballSeq
                ? {
                    ...ball,
                    commentary: message.commentary,
                  }
                : ball
            )
          )
        }

        // New chat message
        if (message.type === 'chat') {
          if (message.message) {
            setChat((previous) => [
              message.message,
              ...previous.filter(
                (item) => item.id !== message.message.id
              ),
            ].slice(0, 5))
          }
        }

        // Updated leaderboard
        if (message.type === 'leaderboard') {
          if (Array.isArray(message.leaderboard)) {
            setLeaderboard(message.leaderboard.slice(0, 5))
          }
        }

        // Replay completed
        if (message.type === 'sync_complete') {
          lastSeqRef.current = Math.max(
            lastSeqRef.current,
            message.lastSeq || 0
          )
        }

        // Server sequence reset
        if (message.type === 'sync_reset') {
          lastSeqRef.current = message.lastSeq || 0
          setBalls([])
        }

        if (message.type === 'error') {
          console.error('WebSocket error:', message.code, message.message)
        }
      }

      ws.onclose = () => {
        if (disposed) return

        setSocketConnected(false)

        reconnectTimer = setTimeout(() => {
          connect()
        }, retryDelay)

        retryDelay = Math.min(retryDelay * 2, 10000)
      }

      ws.onerror = () => {
        ws.close()
      }
    }

    connect()

    return () => {
      disposed = true
      clearTimeout(reconnectTimer)

      ws?.close()
      wsRef.current = null

      setSocketConnected(false)
    }
  }, [featuredId, loading])

  // -----------------------------------------
  // 4. DERIVED MATCH INFORMATION
  // -----------------------------------------

  // naya match shuru hone par teams aur waiting list dobara lao
  const cycle = featured?.cycle

  useEffect(() => {
    if (!cycle) return
    let active = true

    api('/api/matches')
      .then((list) => {
        if (!active) return
        setMatches((previous) =>
          previous.map((match) => {
            const fresh = list.find((item) => item.id === match.id)
            if (!fresh || fresh.cycle !== match.cycle) return match
            const { teams, title, queue, lastResult } = fresh
            return { ...match, teams, title, queue, lastResult }
          })
        )
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [cycle])

  const score = featured?.score
  const teams = featured?.teams || []

  const battingTeamData =
    teams[featured?.battingIndex] ??
    teams.find((team) => team.name === featured?.battingTeam)

  const bowlingTeamData = teams.find(
    (team) => team.name !== battingTeamData?.name
  )

  const queue = featured?.queue ?? []
  const currentBalls = balls.filter((ball) => ball.cycle === featured?.cycle)

  // -----------------------------------------
  // 5. LOADING / ERROR STATES
  // -----------------------------------------

  if (loading) {
    return <PageLoader text="Loading your cricket dashboard..." />
  }

  if (error && !featured) {
    return (
      <Card className="p-6">
        <p className="text-sm text-red-400">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-[#06251b]"
        >
          Retry
        </button>
      </Card>
    )
  }

  // -----------------------------------------
  // 6. HOME UI
  // -----------------------------------------

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-6">

      {/* PICHLE MATCH KA RESULT */}

      {featured?.lastResult && (
        <Card className="flex items-center gap-3 p-4">
          <Trophy size={20} className="shrink-0 text-accent" />
          <p className="text-sm font-bold text-white">
            Last match: {featured.lastResult}
          </p>
        </Card>
      )}

      {/* FEATURED LIVE MATCH */}

      <Card className="overflow-hidden">

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
              Featured Live Match
            </span>

            <span className="text-muted">·</span>

            <span className="text-[11px] text-muted">
              {featured?.title || 'Cricket Match'}
            </span>

            {featured && (
              <MatchStatus status={featured.status} />
            )}
          </div>

          <span className={`flex items-center gap-1.5 text-xs ${
            socketConnected ? 'text-accent' : 'text-yellow-400'
          }`}>
            {socketConnected
              ? <Wifi size={14} />
              : <WifiOff size={14} />}

            {socketConnected ? 'Live Connected' : 'Connecting...'}
          </span>

        </div>

        {featured ? (
          <>
            <div className="grid grid-cols-1 items-center gap-5 px-4 py-6 md:grid-cols-[1fr_auto_1fr] md:px-5">

              {/* BATTING TEAM */}

              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2">
                  <Activity size={23} className="text-accent" />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">
                    {battingTeamData?.name || 'Batting Team'}
                  </p>

                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <span className="text-3xl font-bold tracking-tight text-white">
                      {score
                        ? `${score.runs}/${score.wickets}`
                        : '—'}
                    </span>

                    <span className="text-xs text-muted">
                      {score?.overs ?? '—'} overs
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-muted">
                    Run Rate: {score?.runRate ?? '—'}
                  </p>
                </div>
              </div>

              {/* MATCH INFORMATION */}

              <div className="text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-accent/30 bg-accent/10 text-xs font-bold text-accent">
                  VS
                </div>

                <p className="mt-2 text-xs text-muted">
                  Innings {featured.innings || '—'}
                </p>

                {score?.target != null && (
                  <p className="mt-1 text-xs text-muted">
                    Target: {score.target}
                  </p>
                )}

                {score?.runsNeeded != null && (
                  <p className="mt-1 text-xs text-muted">
                    Need {score.runsNeeded} runs
                    {score.ballsRemaining != null
                      ? ` · ${score.ballsRemaining} balls`
                      : ''}
                  </p>
                )}

                {score?.requiredRate != null && (
                  <p className="mt-1 text-xs text-muted">
                    Required RR: {score.requiredRate}
                  </p>
                )}
              </div>

              {/* BOWLING TEAM */}

              <div className="flex items-center justify-start gap-3 md:justify-end md:text-right">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">
                    {bowlingTeamData?.name || 'Opposition'}
                  </p>

                  <p className="mt-1 text-xs text-muted">
                    Bowling Team
                  </p>
                </div>

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2">
                  <Activity size={23} className="text-muted" />
                </div>
              </div>

            </div>

            {/* RECENT BALLS */}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 md:px-5">

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">
                  Recent balls:
                </span>

                {currentBalls.length ? (
                  currentBalls.map((ball) => (
                    <span
                      key={ball.seq}
                      className={`flex h-7 min-w-7 items-center justify-center rounded-md px-2 text-xs font-bold ${getBallColor(ball)}`}
                      title={ball.commentary || ''}
                    >
                      {getBallLabel(ball)}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-muted">
                    No deliveries yet
                  </span>
                )}
              </div>

              <Link
                to={`/match/${featured.id}`}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-bold text-[#06251b] transition hover:bg-[#10d891]"
              >
                Open Match Centre
                <ArrowRight size={15} />
              </Link>

            </div>
          </>
        ) : (
          <Empty text="No matches available right now." />
        )}

      </Card>

      {/* RECENT & LIVE MATCHES */}

      <section>
        <SectionHeading
          title="Recent & Live Matches"
          subtitle="Next matches in line"
          action={
            <Link
              to="/live"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View all <ArrowRight size={13} className="inline" />
            </Link>
          }
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">

          {queue.length ? (
            queue.map((pair, index) => (
              <Card key={pair[0].name} className="p-4">
                <span className="rounded-full bg-surface-2 px-2 py-1 text-[10px] font-bold uppercase text-muted">
                  {index === 0 ? 'Up Next' : 'Queued'}
                </span>

                <div className="mt-4 space-y-3">
                  {pair.map((team) => (
                    <p key={team.name} className="text-sm font-semibold text-white">
                      {team.name}
                    </p>
                  ))}
                </div>
              </Card>
            ))
          ) : (
            <Card className="p-4 md:col-span-2 xl:col-span-3">
              <Empty text="No waiting matches." />
            </Card>
          )}

        </div>
      </section>

      {/* LEADERBOARD AND FAN CHAT */}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">

        {/* LEADERBOARD */}

        <Card className="overflow-hidden">

          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Quick Leaderboard
              </h2>
              <p className="mt-1 text-xs text-muted">
                Match prediction rankings
              </p>
            </div>

            <Link
              to="/leaderboard"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View All <ArrowRight size={13} className="inline" />
            </Link>
          </div>

          <div className="divide-y divide-border">

            {leaderboard.length ? (
              leaderboard.map((player) => (
                <div
                  key={player.userId}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">

                    <span className="w-5 text-center text-xs font-bold text-muted">
                      {player.rank}
                    </span>

                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2">
                      <Trophy size={15} className="text-accent" />
                    </div>

                    <span className="truncate text-sm font-medium text-white">
                      {player.name}
                    </span>

                  </div>

                  <span className="shrink-0 text-sm font-bold text-white">
                    {player.points}
                    <span className="text-xs text-muted"> pts</span>
                  </span>

                </div>
              ))
            ) : (
              <Empty text="No predictions on the leaderboard yet." />
            )}

          </div>
        </Card>

        {/* FAN CHAT */}

        <Card className="overflow-hidden">

          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Trending Fan Chat
              </h2>
              <p className="mt-1 text-xs text-muted">
                Latest messages from this match
              </p>
            </div>

            <Link
              to="/chat"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Join Chat <ArrowRight size={13} className="inline" />
            </Link>
          </div>

          <div className="divide-y divide-border">

            {chat.length ? (
              chat.map((message) => (
                <div
                  key={message.id}
                  className="flex gap-3 px-4 py-3"
                >

                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-accent">
                    {(message.name || 'F').charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0 flex-1">

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {message.name}
                      </span>

                      <span className="text-[10px] text-muted">
                        {message.createdAt
                          ? new Date(message.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                    </div>

                    <p className="mt-1 break-words text-xs leading-relaxed text-muted">
                      {message.text}
                    </p>

                  </div>
                </div>
              ))
            ) : (
              <Empty text="No chat messages yet." />
            )}

          </div>
        </Card>

      </div>

      {/* FOOTER STATUS */}

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-xs text-muted">

        <span className="flex items-center gap-2">
          {health?.status === 'ok'
            ? <Wifi size={14} className="text-accent" />
            : <WifiOff size={14} />}

          API: {health?.status || 'Unknown'}
        </span>

        <span className="flex items-center gap-2">
          <Radio size={14} />
          {health?.liveFans ?? 0} connected fans
        </span>

        <span className="flex items-center gap-2">
          <Clock3 size={14} />
          Server uptime: {health?.uptimeSeconds ?? 0}s
        </span>

      </div>

    </div>
  )
}