'use strict';
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MatchEngine } = require('../../src/services/matchEngine');
const { ScoringError } = require('../../src/services/scoringService');
const { bus, EVENTS } = require('../../src/utils/eventBus');
const { createRng } = require('../../src/utils/rng');
const { createMemoryStore } = require('../helpers/memoryStore');
const demo = require('../../src/config/demoMatch');

const matchDoc = { matchId: 'demo', teams: demo.teams, maxOvers: 5 };
const make = (store = createMemoryStore(), seed = 42) => new MatchEngine(matchDoc, { store, rng: createRng(seed), retainCycles: 3 });

test('seq is unique, contiguous and increasing; scoreboard is correct after EVERY ball (3 full cycles)', async () => {
  const store = createMemoryStore();
  const engine = make(store);
  const seen = [];
  const onBall = (matchId, ball) => seen.push(ball);
  bus.on(EVENTS.BALL, onBall);
  try {
    let cycles = 0;
    while (cycles < 3) {
      const b = await engine.bowl();
      if (b.matchEnd) cycles += 1;
    }
  } finally {
    bus.off(EVENTS.BALL, onBall);
  }
  assert.equal(seen.length, store.balls.length, 'every saved ball was broadcast');
  seen.forEach((b, i) => assert.equal(b.seq, i + 1, 'seq contiguous from 1'));
  assert.equal(new Set(seen.map((b) => b.seq)).size, seen.length);

  // Independent re-computation of the scoreboard with plain arithmetic (does not use scoringService).
  const running = {};
  let results = 0;
  for (const b of seen) {
    const key = `${b.cycle}:${b.innings}`;
    const r = (running[key] ||= { runs: 0, wickets: 0, legal: 0 });
    r.runs += b.runs;
    r.wickets += b.wicket ? 1 : 0;
    r.legal += b.legal ? 1 : 0;
    assert.equal(b.score.runs, r.runs, `runs after seq ${b.seq}`);
    assert.equal(b.score.wickets, r.wickets, `wickets after seq ${b.seq}`);
    assert.equal(b.score.legalBalls, r.legal, `legal balls after seq ${b.seq}`);
    assert.equal(b.score.overs, `${Math.floor(r.legal / 6)}.${r.legal % 6}`);
    assert.equal(b.runs, b.runsBat + b.extras, 'total = bat + extras');
    assert.equal(b.legal, !['wide', 'noball'].includes(b.extraType));
    assert.ok(r.wickets <= 10 && r.legal <= 30);
    assert.ok(b.commentary.length > 5);
    if (b.matchEnd) {
      results += 1;
      assert.ok(b.result);
    }
  }
  assert.equal(results, 3);
  // 2nd innings target = innings 1 total + 1
  const first = seen.find((b) => b.cycle === 1 && b.innings === 1 && b.inningsEnd);
  const secondBall = seen.find((b) => b.cycle === 1 && b.innings === 2);
  assert.equal(secondBall.score.target, first.score.runs + 1);
  // cycles alternate who bats first
  assert.notEqual(seen.find((b) => b.cycle === 1).battingTeam, seen.find((b) => b.cycle === 2).battingTeam);
  assert.ok(store.state.pruned.length >= 1, 'old cycles are pruned');
});

test('resumes after a restart: continues the sequence and the scoreboard', async () => {
  const store = createMemoryStore();
  const a = make(store, 7);
  for (let i = 0; i < 37; i += 1) await a.bowl();
  const before = store.balls[store.balls.length - 1];

  const b = make(store, 99); // a brand new engine, as after a server restart
  await b.init();
  assert.equal(b.lastSeq, 37);
  assert.deepEqual(b.getDisplay().score, before.score);
  const next = await b.bowl();
  assert.equal(next.seq, 38);
  assert.equal(next.cycle, before.cycle);
  assert.ok(next.score.runs >= before.score.runs || next.innings !== before.innings);
});

test('a failed save leaves NO gap in seq and does not change the score', async () => {
  const store = createMemoryStore();
  const engine = make(store);
  await engine.bowl();
  await engine.bowl();
  const scoreBefore = engine.getDisplay().score;
  store.state.failNextInsert = true;
  await assert.rejects(() => engine.bowl(), /simulated database failure/);
  assert.equal(engine.lastSeq, 2);
  assert.deepEqual(engine.getDisplay().score, scoreBefore);
  const next = await engine.bowl();
  assert.equal(next.seq, 3);
});

test('concurrent bowl() calls are serialised: no duplicate or skipped seq', async () => {
  const store = createMemoryStore();
  const engine = make(store);
  const balls = await Promise.all(Array.from({ length: 25 }, () => engine.bowl()));
  assert.deepEqual(balls.map((b) => b.seq), Array.from({ length: 25 }, (_, i) => i + 1));
});

test('admin-forced outcome works, invalid outcome is rejected without side effects', async () => {
  const engine = make();
  const six = await engine.bowl({ runsBat: 6 });
  assert.equal(six.runs, 6);
  assert.equal(six.score.runs, 6);
  const wide = await engine.bowl({ extraType: 'wide' });
  assert.equal(wide.legal, false);
  assert.equal(wide.score.legalBalls, 1);
  assert.equal(wide.overBall, '0.1');
  await assert.rejects(() => engine.bowl({ extraType: 'wide', runsBat: 3 }), ScoringError);
  assert.equal(engine.lastSeq, 2);
});

test('prediction window follows the over lifecycle', async () => {
  const engine = make();
  assert.deepEqual(engine.getWindow(), { cycle: 1, innings: 1, startedOvers: 0, firstOpenOver: 1, maxOvers: 5 });
  await engine.bowl({ extraType: 'wide' }); // a wide starts over 1
  assert.equal(engine.getWindow().firstOpenOver, 2);
  for (let i = 0; i < 6; i += 1) await engine.bowl({});
  assert.equal(engine.getWindow().firstOpenOver, 2, 'over 1 done, over 2 not started yet');
  await engine.bowl({});
  assert.equal(engine.getWindow().firstOpenOver, 3);
});

test('innings change resets the window and sets the target', async () => {
  const engine = make();
  let ball;
  do {
    ball = await engine.bowl({ wicket: { kind: 'bowled' } });
  } while (!ball.inningsEnd);
  assert.equal(ball.score.wickets, 10);
  assert.equal(engine.getWindow().innings, 2);
  assert.equal(engine.getWindow().firstOpenOver, 1);
  const first = await engine.bowl({ runsBat: 1 });
  assert.equal(first.innings, 2);
  assert.equal(first.score.target, 1);
});

test('chase result strings', async () => {
  const engine = make();
  // innings 1: all out for 0 => target 1
  let b;
  do b = await engine.bowl({ wicket: { kind: 'bowled' } }); while (!b.inningsEnd);
  b = await engine.bowl({ runsBat: 1 });
  assert.equal(b.matchEnd, true);
  assert.match(b.result, /won by 10 wickets$/);
});

test('simulated ball rhythm: 3 balls with a 40ms interval via SimulatorJob', async () => {
  const SimulatorJob = require('../../src/jobs/simulatorJob');
  const engine = make();
  const job = new SimulatorJob(engine, { intervalMs: 40 });
  job.start();
  await new Promise((r) => setTimeout(r, 400));
  job.stop();
  const n = engine.lastSeq;
  assert.ok(n >= 6 && n <= 11, `expected roughly 10 balls, got ${n}`);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(engine.lastSeq, n, 'stopped means stopped');
});
