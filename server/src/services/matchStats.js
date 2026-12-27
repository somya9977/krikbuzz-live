'use strict';
/**
 * PURE: turns the stored balls of one cycle into the "facts" the Ask feature may use.
 * Every number the AI or the rule engine can quote is computed HERE, in code, from stored deliveries.
 * The AI only phrases; it never calculates.
 */
const { formatOvers, calcRunRate } = require('../utils/cricket');

function computeInnings(balls, teams) {
  const first = balls[0];
  const batters = new Map();
  const bowlers = new Map();
  const runsByOver = new Map();
  const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
  let fours = 0;
  let sixes = 0;
  const fallOfWickets = [];

  const batter = (name) => {
    if (!batters.has(name)) batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    return batters.get(name);
  };

  for (const b of balls) {
    const striker = batter(b.batter);
    batter(b.nonStriker);
    const faced = b.extraType !== 'wide';
    if (faced) striker.balls += 1;
    striker.runs += b.runsBat;
    if (faced && b.runsBat === 4) { striker.fours += 1; fours += 1; }
    if (faced && b.runsBat === 6) { striker.sixes += 1; sixes += 1; }

    if (b.extraType === 'wide') extras.wides += b.extras;
    else if (b.extraType === 'noball') extras.noBalls += 1; // only the penalty run is an extra
    else if (b.extraType === 'bye') extras.byes += b.extras;
    else if (b.extraType === 'legbye') extras.legByes += b.extras;
    extras.total += b.extraType === 'noball' ? 1 : b.extras;

    if (!bowlers.has(b.bowler)) bowlers.set(b.bowler, { name: b.bowler, legalBalls: 0, runsConceded: 0, wickets: 0 });
    const bw = bowlers.get(b.bowler);
    if (b.legal) bw.legalBalls += 1;
    bw.runsConceded += b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras : 0);
    if (b.wicket && b.wicketKind !== 'runout') bw.wickets += 1;

    runsByOver.set(b.over, (runsByOver.get(b.over) || 0) + b.runs);

    if (b.wicket) {
      batter(b.playerOut).out = b.wicketKind;
      fallOfWickets.push({ score: `${b.score.runs}/${b.score.wickets}`, batter: b.playerOut, how: b.wicketKind, over: b.overBall });
    }
  }

  const last = balls[balls.length - 1];
  return {
    innings: first.innings,
    battingTeam: teams[first.battingTeam].name,
    bowlingTeam: teams[1 - first.battingTeam].name,
    score: `${last.score.runs}/${last.score.wickets}`,
    runs: last.score.runs,
    wickets: last.score.wickets,
    overs: last.score.overs,
    runRate: last.score.runRate,
    target: last.score.target,
    extras,
    fours,
    sixes,
    batters: [...batters.values()],
    bowlers: [...bowlers.values()].map((b) => ({
      name: b.name,
      overs: formatOvers(b.legalBalls),
      runsConceded: b.runsConceded,
      wickets: b.wickets,
      economy: calcRunRate(b.runsConceded, b.legalBalls),
    })),
    fallOfWickets,
    runsByOver: [...runsByOver.entries()].map(([over, runs]) => ({ over, runs })),
  };
}

/** @param balls  all balls of ONE cycle, oldest first */
function buildFacts({ title, teams, maxOvers, display, lastResult, balls }) {
  const inningsList = [];
  for (const innings of [1, 2]) {
    const part = balls.filter((b) => b.innings === innings);
    if (part.length) inningsList.push(computeInnings(part, teams));
  }
  const s = display.score;
  const lastBall = balls[balls.length - 1];
  return {
    match: title,
    squads: teams.map((t) => ({ team: t.name, players: t.players })),
    oversPerInnings: maxOvers,
    cycle: display.cycle,
    now: {
      innings: display.innings,
      battingTeam: teams[display.battingTeam].name,
      bowlingTeam: teams[1 - display.battingTeam].name,
      score: `${s.runs}/${s.wickets}`,
      overs: s.overs,
      runRate: s.runRate,
      target: s.target,
      runsNeeded: s.runsNeeded,
      ballsRemaining: s.ballsRemaining,
      requiredRate: s.requiredRate,
    },
    lastResult: lastResult || null,
    innings: inningsList,
    lastBalls: balls.slice(-12).map((b) => ({
      ball: b.overBall,
      innings: b.innings,
      bowler: b.bowler,
      batter: b.batter,
      runs: b.runs,
      extra: b.extraType === 'none' ? null : b.extraType,
      wicket: b.wicket ? `${b.wicketKind}, ${b.playerOut} out` : null,
    })),
    ballsRecorded: lastBall ? lastBall.seq : 0,
  };
}

module.exports = { buildFacts, computeInnings };
