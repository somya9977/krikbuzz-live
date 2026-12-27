import { useNavigate, useParams } from 'react-router-dom'
import { DEFAULT_MATCH_ID } from '../../lib/constants'
import { clearAuth, getAuth } from '../../lib/auth'
import { PageError, PageLoader } from '../../components/PageState'
import { useLiveMatch } from './useLiveMatch'
import { ScoreCard, Commentary } from './ScorePanel'
import { Prediction, Leaderboard, FanChat, AskAI } from './SidePanels'

function MatchCentre({ id }) {
  const { match, balls, chat, addChat, leaderboard, connected, error } = useLiveMatch(id)
  const navigate = useNavigate()
  const auth = getAuth()

  const logout = () => {
    clearAuth()
    navigate('/auth', { replace: true })
  }

  if (error) return <PageError message={error} />
  if (!match) return <PageLoader text="Loading match..." />

  const teams = match.teams
  const team = teams[match.battingIndex] ?? teams.find((t) => t.name === match.battingTeam) ?? teams[0]
  const opponent = teams.find((t) => t.name !== team.name)
  const inningsBalls = balls.filter((b) => b.cycle === match.cycle && b.innings === match.innings)
  const token = auth.token

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={connected ? 'text-accent' : 'text-warn'}>
          ● {connected ? 'LIVE • Connected' : 'Reconnecting...'}
        </span>
      </div>
      {match.lastResult && (
        <p className="rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm font-bold">
          Last match: {match.lastResult}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <ScoreCard match={match} balls={inningsBalls} team={team} opponent={opponent} />
          <Commentary balls={inningsBalls} />
        </div>
        <div className="space-y-4">
          <Prediction id={id} match={match} balls={inningsBalls} allBalls={balls} leaderboard={leaderboard} token={token} onExpired={logout} />
          <div className="grid gap-4 md:grid-cols-2">
            <Leaderboard rows={leaderboard} userId={auth.user.id} />
            <FanChat id={id} messages={chat} onSent={addChat} token={token} onExpired={logout} />
          </div>
          <AskAI id={id} token={token} />
        </div>
      </div>
    </div>
  )
}

export default function LivePage() {
  const { id = DEFAULT_MATCH_ID } = useParams()
  return <MatchCentre key={id} id={id} />
}