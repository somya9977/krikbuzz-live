'use strict';
/**
 * MatchEngine = "the scorer". One instance per match, living in memory.
 *
 * Its one job: bowl the next ball.
 *   1. decide what happens (generator, or an admin-forced outcome)
 *   2. apply the cricket rules (scoringService)
 *   3. save the ball with the next sequence number
 *   4. announce it on the event bus (sockets, predictions, AI commentary react to that)
 *
 * Guarantees
 *   - Balls are created strictly one at a time (Mutex), so `seq` is unique and increasing.
 *   - If saving fails, NOTHING changes in memory, so there is never a hole in `seq`.
 *   - Each ball stores the engine state needed for the NEXT ball, so after a restart
 *     we simply read the last ball and carry on.
 */
const env = require('../config/env');
const logger = require('../utils/logger');
const Mutex = require('../utils/mutex');
const { createRng } = require('../utils/rng');
const { bus, EVENTS } = require('../utils/eventBus');
const { publicBall } = require('../utils/serializers');
const { createInnings, applyDelivery, snapshot, startedOvers } = require('./scoringService');
const { generateDelivery } = require('./deliveryGenerator');
const { templateCommentary } = require('./templateCommentary');
const { mongoStore } = require('./ballStore');

/** Context for the very first ball of a cycle (one full loop of the demo match). */
function freshContext(cycle) {
  return {
    cycle,
    innings: 1,
    battingTeam: (cycle - 1) % 2, // teams alternate who bats first
    state: createInnings(),
    innings1: null,
  };
}

function describeResult(teams, ctx, finalState, rules) {
  const chasing = teams[ctx.battingTeam];
  const defending = teams[1 - ctx.battingTeam];
  const target = ctx.state.target;
  if (finalState.runs >= target) {
    const left = rules.maxWickets - finalState.wickets;
    return `${chasing.name} won by ${left} wicket${left === 1 ? '' : 's'}`;
  }
  if (finalState.runs === target - 1) return 'Match tied';
  const margin = target - 1 - finalState.runs;
  return `${defending.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

class MatchEngine {
  /**
   * @param matchDoc  plain match object ({ matchId, teams, maxOvers })
   * @param options   { store, rng, retainCycles }  (all optional, used by tests)
   */
  constructor(matchDoc, { store = mongoStore, rng = createRng(), retainCycles = env.simulator.retainCycles, fixtures } = {}) {
    this.matchId = matchDoc.matchId;
    this.fixtures = fixtures || [matchDoc.teams];
    this.maxOvers = matchDoc.maxOvers;
    this.store = store;
    this.rng = rng;
    this.retainCycles = retainCycles;
    this.mutex = new Mutex();

    this.lastSeq = 0;
    this.ctx = freshContext(1);
    this.lastResult = null;
    this.display = this._initialDisplay();
  }

  teamsFor(cycle) {
    return this.fixtures[(cycle - 1) % this.fixtures.length];
  }

  /** Teams of the match being bowled now. */
  get teams() {
    return this.teamsFor(this.ctx.cycle);
  }

  _rules(teamIdx) {
    return { maxOvers: this.maxOvers, maxWickets: this.teams[teamIdx].players.length - 1 };
  }

  _initialDisplay() {
    return {
      cycle: 1,
      innings: 1,
      battingTeam: 0,
      score: snapshot(createInnings(), this._rules(0)),
    };
  }

  /** Resume from the database after a (re)start. */
  async init() {
    const last = await this.store.loadLastBall(this.matchId);
    if (!last) return this;
    if (!last.engine) throw new Error(`Ball ${last.seq} of match ${this.matchId} has no engine state; cannot resume`);
    this.lastSeq = last.seq;
    this.ctx = last.engine;
    this.display = { cycle: last.cycle, innings: last.innings, battingTeam: last.battingTeam, score: last.score };
    this.lastResult = await this.store.loadLastResult(this.matchId);
    return this;
  }

  /** Bowl one ball. `override` lets an admin force an outcome (used by /simulate). */
  bowl(override) {
    return this.mutex.run(() => this._bowl(override));
  }

  async _bowl(override) {
    const ctx = this.ctx;
    const batting = this.teams[ctx.battingTeam];
    const bowling = this.teams[1 - ctx.battingTeam];
    const rules = this._rules(ctx.battingTeam);

    // Steps 1 + 2. A ScoringError is thrown here BEFORE anything is saved or changed.
    const input = override || generateDelivery(ctx.state, this.rng);
    const { next, facts } = applyDelivery(ctx.state, input, rules);

    const bowlers = bowling.players.slice(-5);
    const bowler = bowlers[(facts.over - 1) % bowlers.length];

    // What does the engine look like for the NEXT ball?
    let nextCtx = { ...ctx, state: next };
    let matchEnd = false;
    let result = null;
    if (facts.inningsEnd) {
      if (ctx.innings === 1) {
        nextCtx = {
          cycle: ctx.cycle,
          innings: 2,
          battingTeam: 1 - ctx.battingTeam,
          state: createInnings({ target: next.runs + 1 }),
          innings1: snapshot(next, rules),
        };
      } else {
        matchEnd = true;
        result = describeResult(this.teams, ctx, next, rules);
        nextCtx = freshContext(ctx.cycle + 1);
      }
    }

    const seq = this.lastSeq + 1;
    const doc = {
      matchId: this.matchId,
      seq,
      cycle: ctx.cycle,
      innings: ctx.innings,
      battingTeam: ctx.battingTeam,
      over: facts.over,
      ballInOver: facts.ballInOver,
      overBall: `${facts.over - 1}.${facts.ballInOver}`,
      legal: facts.legal,
      batter: batting.players[facts.strikerBefore],
      nonStriker: batting.players[facts.nonStrikerBefore],
      bowler,
      runs: facts.runs,
      runsBat: facts.runsBat,
      extras: facts.extras,
      extraType: facts.extraType,
      wicket: facts.wicket,
      wicketKind: facts.wicketKind,
      playerOut: facts.playerOutIdx === null ? null : batting.players[facts.playerOutIdx],
      freeHit: facts.freeHit,
      inningsEnd: facts.inningsEnd,
      matchEnd,
      result,
      score: snapshot(next, rules),
      engine: nextCtx,
    };
    doc.commentary = templateCommentary(doc);

    // Step 3. If this throws, `this.ctx` and `this.lastSeq` are untouched => no gap in seq.
    const saved = await this.store.insertBall(doc);

    this.ctx = nextCtx;
    this.lastSeq = seq;
    this.display = { cycle: doc.cycle, innings: doc.innings, battingTeam: doc.battingTeam, score: doc.score };
    if (matchEnd) this.lastResult = result;

    // Step 4. Broadcast first, bookkeeping after: fans must never wait for housekeeping.
    const ball = publicBall(saved);
    try {
      bus.emit(EVENTS.BALL, this.matchId, ball);
    } catch (err) {
      logger.error('ball listener failed', err);
    }

    try {
      await this.store.updateMatchCache(this.matchId, {
        lastSeq: seq,
        cycle: doc.cycle,
        innings: doc.innings,
        battingTeam: doc.battingTeam,
        score: doc.score,
        status: 'live',
        lastResult: this.lastResult,
      });
    } catch (err) {
      logger.error(`match cache update failed (seq ${seq}); balls are still safe`, err);
    }

    if (matchEnd) {
      this.store
        .pruneOldCycles(this.matchId, nextCtx.cycle - this.retainCycles)
        .catch((err) => logger.error('retention prune failed', err));
    }
    return ball;
  }

  /** Live numbers for the match list / detail endpoints (no DB read needed). */
  getDisplay() {
    const { cycle } = this.display;
    const teams = this.teamsFor(cycle);
    const count = this.fixtures.length;
    // next groups in order (3 waiting when there are 4 groups)
    const queue = Array.from({ length: count - 1 }, (_, i) =>
      this.teamsFor(cycle + i + 1).map(({ name, shortName }) => ({ name, shortName }))
    );
    const title = count > 1 ? `${teams[0].name} vs ${teams[1].name}` : undefined;
    return { ...this.display, teams, title, queue, lastSeq: this.lastSeq, lastResult: this.lastResult };
  }

  /**
   * Which overs can still be predicted?  An over is "started" as soon as ANY delivery
   * (even a wide) has been bowled in it. Only overs after that are open.
   */
  getWindow() {
    const started = startedOvers(this.ctx.state);
    return {
      cycle: this.ctx.cycle,
      innings: this.ctx.innings,
      startedOvers: started,
      firstOpenOver: started + 1,
      maxOvers: this.maxOvers,
    };
  }
}

module.exports = { MatchEngine, freshContext, describeResult };