'use strict';
/**
 * PURE cricket scoring rules. No database, no Express, no randomness.
 * Give it the innings state + one delivery, get back the new state + what happened.
 * Because it is pure, it is easy to unit test and easy to explain in the walkthrough.
 *
 * Rules implemented
 *  - wide      : +1 run penalty (+ any extra runs). NOT a legal ball. Batter gets nothing.
 *  - no-ball   : +1 run penalty + runs off the bat. NOT a legal ball. Next ball is a FREE HIT.
 *  - bye/legbye: runs go to "extras", ball IS legal (counts towards the over).
 *  - wicket    : bowled/caught/lbw/stumped/runout. On a no-ball or free hit only a run out counts.
 *  - an over = 6 LEGAL balls. Wides/no-balls are re-bowled.
 *  - innings ends when: all out, overs finished, or (2nd innings) target reached.
 */
const { BALLS_PER_OVER, formatOvers, calcRunRate, round2 } = require('../utils/cricket');

class ScoringError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScoringError';
  }
}

const EXTRA_TYPES = ['none', 'wide', 'noball', 'bye', 'legbye'];
const WICKET_KINDS = ['bowled', 'caught', 'lbw', 'runout', 'stumped'];

/** Fresh innings. striker/nonStriker/nextBatter are INDEXES into the batting team's player list. */
function createInnings({ target = null } = {}) {
  return {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    deliveriesInOver: 0, // every delivery in the current over, including wides/no-balls
    freeHit: false,
    target,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
  };
}

function normalizeDelivery(input = {}) {
  const wicket = input.wicket
    ? { kind: input.wicket.kind, playerOut: input.wicket.playerOut === 'nonStriker' ? 'nonStriker' : 'striker' }
    : null;
  return {
    extraType: input.extraType ?? 'none',
    runsBat: input.runsBat ?? 0,
    extraRuns: input.extraRuns ?? 0,
    wicket,
  };
}

function validate(state, d, rules) {
  if (!EXTRA_TYPES.includes(d.extraType)) throw new ScoringError(`Unknown extraType "${d.extraType}"`);
  if (state.wickets >= rules.maxWickets) throw new ScoringError('Innings is already over (all out)');
  for (const [name, value] of [['runsBat', d.runsBat], ['extraRuns', d.extraRuns]]) {
    if (!Number.isInteger(value) || value < 0 || value > 7) {
      throw new ScoringError(`${name} must be a whole number between 0 and 7`);
    }
  }
  if (d.extraType === 'wide' && d.runsBat !== 0) throw new ScoringError('A wide cannot have runs off the bat');
  if (d.extraType === 'none' && d.extraRuns !== 0) {
    throw new ScoringError('extraRuns only applies to wide, noball, bye and legbye');
  }
  if ((d.extraType === 'bye' || d.extraType === 'legbye') && (d.runsBat !== 0 || d.extraRuns < 1)) {
    throw new ScoringError('Byes/leg byes need extraRuns >= 1 and no runs off the bat');
  }
  if (d.wicket) {
    const kind = d.wicket.kind;
    if (!WICKET_KINDS.includes(kind)) throw new ScoringError(`Unknown wicket kind "${kind}"`);
    const onlyRunOut = state.freeHit || ['noball', 'bye', 'legbye'].includes(d.extraType);
    if (onlyRunOut && kind !== 'runout') throw new ScoringError('Only a run out is possible on this delivery');
    if (d.extraType === 'wide' && !['stumped', 'runout'].includes(kind)) {
      throw new ScoringError('Off a wide only stumped or run out is possible');
    }
    if (kind !== 'runout' && d.runsBat !== 0) throw new ScoringError('runsBat must be 0 for this dismissal');
  }
}

/**
 * @param state  innings state (see createInnings)
 * @param input  { extraType, runsBat, extraRuns, wicket: { kind, playerOut } | null }
 * @param rules  { maxOvers, maxWickets }
 * @returns { next, facts }  next = new state (state is never mutated), facts = what happened on this ball
 */
function applyDelivery(state, input, rules) {
  const d = normalizeDelivery(input);
  validate(state, d, rules);

  const legal = d.extraType === 'none' || d.extraType === 'bye' || d.extraType === 'legbye';
  const extras =
    d.extraType === 'wide' || d.extraType === 'noball' ? 1 + d.extraRuns : d.extraType === 'none' ? 0 : d.extraRuns;
  const runs = d.runsBat + extras;

  const over = Math.floor(state.legalBalls / BALLS_PER_OVER) + 1; // 1-based over number
  const legalBalls = state.legalBalls + (legal ? 1 : 0);
  const ballInOver = legalBalls - (over - 1) * BALLS_PER_OVER; // legal balls bowled in this over so far
  const overComplete = legal && legalBalls % BALLS_PER_OVER === 0;

  // ---- batters on strike ----
  let { striker, nonStriker, nextBatter } = state;
  const wickets = state.wickets + (d.wicket ? 1 : 0);
  const outIdx = d.wicket ? (d.wicket.playerOut === 'nonStriker' ? state.nonStriker : state.striker) : null;

  // Odd number of runs run => batters cross.
  const runsRun =
    d.extraType === 'none' ? d.runsBat : d.extraType === 'noball' ? d.runsBat + d.extraRuns : d.extraRuns;
  if (runsRun % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

  if (d.wicket && wickets < rules.maxWickets) {
    if (striker === outIdx) striker = nextBatter;
    else nonStriker = nextBatter;
    nextBatter += 1;
  }
  if (overComplete) [striker, nonStriker] = [nonStriker, striker]; // new over => other end faces

  const next = {
    runs: state.runs + runs,
    wickets,
    legalBalls,
    deliveriesInOver: overComplete ? 0 : state.deliveriesInOver + 1,
    // no-ball => next ball is a free hit; a wide during a free hit keeps the free hit alive
    freeHit: d.extraType === 'noball' || (state.freeHit && d.extraType === 'wide'),
    target: state.target,
    striker,
    nonStriker,
    nextBatter,
  };

  const inningsEnd =
    wickets >= rules.maxWickets ||
    legalBalls >= rules.maxOvers * BALLS_PER_OVER ||
    (next.target !== null && next.runs >= next.target);

  const facts = {
    over,
    ballInOver,
    legal,
    extraType: d.extraType,
    extras,
    runsBat: d.runsBat,
    runs,
    wicket: Boolean(d.wicket),
    wicketKind: d.wicket ? d.wicket.kind : null,
    playerOutIdx: outIdx,
    strikerBefore: state.striker,
    nonStrikerBefore: state.nonStriker,
    freeHit: state.freeHit,
    overComplete,
    inningsEnd,
  };
  return { next, facts };
}

/** The public scoreboard numbers after a delivery. */
function snapshot(state, rules) {
  const ballsRemaining = Math.max(0, rules.maxOvers * BALLS_PER_OVER - state.legalBalls);
  const chasing = state.target !== null;
  const runsNeeded = chasing ? Math.max(0, state.target - state.runs) : null;
  return {
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: formatOvers(state.legalBalls),
    runRate: calcRunRate(state.runs, state.legalBalls),
    target: state.target,
    runsNeeded,
    ballsRemaining,
    requiredRate: chasing && ballsRemaining > 0 ? round2((runsNeeded * BALLS_PER_OVER) / ballsRemaining) : null,
  };
}

/** How many overs have had at least one delivery (used to lock predictions). */
function startedOvers(state) {
  return Math.floor(state.legalBalls / BALLS_PER_OVER) + (state.deliveriesInOver > 0 ? 1 : 0);
}

module.exports = { ScoringError, EXTRA_TYPES, WICKET_KINDS, createInnings, applyDelivery, snapshot, startedOvers };
