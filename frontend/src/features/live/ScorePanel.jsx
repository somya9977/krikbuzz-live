import { useState } from 'react'

export const card = 'rounded-xl border border-border bg-surface p-4 md:p-5'

const ballText = (b) => {
  if (b.wicket) return 'W'
  if (b.extraType === 'wide') return `${b.runs}Wd`
  if (b.extraType === 'noball') return `${b.runs}Nb`
  return b.runs
}
const ballColor = (b) =>
  b.wicket ? 'bg-danger text-white' : b.runsBat === 4 || b.runsBat === 6 ? 'bg-accent text-bg' : 'bg-surface-2'

// Sirf display stats. Official score hamesha backend ka match.score hai.
export function getStats(balls) {
  const last = balls.at(-1)
  if (!last) return null
  const batter = (name) => {
    const faced = balls.filter((b) => b.batter === name)
    return {
      name,
      runs: faced.reduce((s, b) => s + b.runsBat, 0),
      balls: faced.filter((b) => b.extraType !== 'wide').length,
    }
  }
  const spell = balls.filter((b) => b.bowler === last.bowler)
  const legal = spell.filter((b) => b.legal).length
  const wicketIndex = balls.findLastIndex((b) => b.wicket)
  const stand = balls.slice(wicketIndex + 1)
  return {
    batters: [last.batter, last.nonStriker].filter((n) => n !== last.playerOut).map(batter),
    bowler: {
      name: last.bowler,
      overs: `${Math.floor(legal / 6)}.${legal % 6}`,
      runs: spell.reduce((s, b) => s + (['bye', 'legbye'].includes(b.extraType) ? b.runsBat : b.runs), 0),
      wickets: spell.filter((b) => b.wicket && b.wicketKind !== 'runout').length,
    },
    standRuns: stand.reduce((s, b) => s + b.runs, 0),
    standBalls: stand.filter((b) => b.extraType !== 'wide').length,
    lastWicket: balls[wicketIndex],
  }
}

export function ScoreCard({ match, balls, team, opponent }) {
  const { score } = match
  const stats = getStats(balls)

  return (
    <section className={card}>
      <h1 className="text-xl font-bold uppercase">{team?.name} vs {opponent?.name}</h1>
      <p className="mt-1 text-sm text-muted">
        Innings {match.innings}
        {score.runsNeeded != null && ` • Need ${score.runsNeeded} from ${score.ballsRemaining} balls`}
        {` • RR: ${score.runRate}`}
        {score.requiredRate != null && ` • RRR: ${score.requiredRate}`}
      </p>

      <div className="mt-4 flex flex-wrap justify-between gap-6 border-t border-border pt-4">
        <div>
          <p className="text-sm font-bold uppercase">{team?.name}</p>
          <p className="text-5xl font-bold">{score.runs}/{score.wickets}</p>
          <p className="text-sm text-muted">{score.overs} overs</p>
        </div>
        {stats && (
          <div className="min-w-56 space-y-1 text-sm">
            {stats.batters.map((p) => (
              <p key={p.name} className="flex justify-between gap-6">
                <span>{p.name}</span>
                <span><b>{p.runs}*</b> <span className="text-muted">({p.balls})</span></span>
              </p>
            ))}
            <p className="flex justify-between gap-6 pt-2">
              <span>{stats.bowler.name}</span>
              <b>{stats.bowler.overs}-{stats.bowler.runs}-{stats.bowler.wickets}</b>
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
        {balls.slice(-6).reverse().map((b) => (
          <span key={b.seq} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-xs">
            <span className="text-muted">{b.overBall}</span>
            <span className={`rounded px-1.5 font-bold ${ballColor(b)}`}>{ballText(b)}</span>
          </span>
        ))}
      </div>

      {stats && (
        <p className="mt-3 text-xs text-muted">
          Current partnership: {stats.standRuns} ({stats.standBalls} balls)
          {stats.lastWicket &&
            ` • Last wicket: ${stats.lastWicket.playerOut} (${stats.lastWicket.wicketKind})`}
        </p>
      )}
    </section>
  )
}

const FILTERS = {
  All: () => true,
  Wickets: (b) => b.wicket,
  Boundaries: (b) => b.runsBat === 4 || b.runsBat === 6,
}

export function Commentary({ balls }) {
  const [filter, setFilter] = useState('All')
  const list = balls.filter(FILTERS[filter]).reverse()

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <h2 className="text-xs font-bold uppercase text-muted">Ball-by-ball commentary</h2>
        <div className="flex gap-1">
          {Object.keys(FILTERS).map((name) => (
            <button
              key={name}
              onClick={() => setFilter(name)}
              className={`rounded-md px-3 py-1 text-xs ${filter === name ? 'bg-surface-2 text-white' : 'text-muted'}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <ul className="max-h-[480px] overflow-y-auto">
        {list.map((b) => (
          <li key={b.seq} className="flex justify-between gap-3 border-b border-border/50 py-3">
            <div>
              <p className="text-sm font-bold">{b.overBall} • {b.bowler} to {b.batter}</p>
              <p className="mt-1 text-sm text-muted">{b.commentary}</p>
            </div>
            <span className={`h-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${ballColor(b)}`}>{ballText(b)}</span>
          </li>
        ))}
        {!list.length && <li className="py-6 text-center text-sm text-muted">No balls yet.</li>}
      </ul>
    </section>
  )
}