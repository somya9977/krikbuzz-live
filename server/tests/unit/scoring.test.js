'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createInnings, applyDelivery, snapshot, startedOvers, ScoringError } = require('../../src/services/scoringService');
const { formatOvers, calcRunRate, bucketForRuns, normalizeBucket, predictionPoints } = require('../../src/utils/cricket');

const RULES = { maxOvers: 5, maxWickets: 10 };
const bowl = (state, input) => applyDelivery(state, input, RULES);

test('normal ball: runs off the bat count and the ball is legal', () => {
  const { next, facts } = bowl(createInnings(), { runsBat: 4 });
  assert.equal(next.runs, 4);
  assert.equal(next.legalBalls, 1);
  assert.equal(facts.legal, true);
  assert.equal(facts.runs, 4);
});

test('wide: 1 penalty run, NOT a legal ball, over does not advance', () => {
  const { next, facts } = bowl(createInnings(), { extraType: 'wide' });
  assert.equal(next.runs, 1);
  assert.equal(next.legalBalls, 0);
  assert.equal(facts.legal, false);
  assert.equal(facts.extras, 1);
  assert.equal(next.deliveriesInOver, 1);
});

test('wide that runs to the boundary gives 1 + 4 = 5', () => {
  const { next } = bowl(createInnings(), { extraType: 'wide', extraRuns: 4 });
  assert.equal(next.runs, 5);
  assert.equal(next.legalBalls, 0);
});

test('wide cannot have bat runs', () => {
  assert.throws(() => bowl(createInnings(), { extraType: 'wide', runsBat: 2 }), ScoringError);
});

test('no-ball: penalty + bat runs, illegal, next ball is a free hit', () => {
  const { next, facts } = bowl(createInnings(), { extraType: 'noball', runsBat: 6 });
  assert.equal(next.runs, 7);
  assert.equal(next.legalBalls, 0);
  assert.equal(facts.legal, false);
  assert.equal(next.freeHit, true);
});

test('free hit: only a run out can dismiss; free hit clears after a legal ball', () => {
  let { next } = bowl(createInnings(), { extraType: 'noball' });
  assert.throws(() => bowl(next, { wicket: { kind: 'bowled' } }), ScoringError);
  ({ next } = bowl(next, { extraType: 'wide' }));
  assert.equal(next.freeHit, true, 'wide keeps the free hit alive');
  const afterRunOut = bowl(next, { wicket: { kind: 'runout' }, runsBat: 1 });
  assert.equal(afterRunOut.next.wickets, 1);
  assert.equal(afterRunOut.next.freeHit, false);
});

test('byes and leg byes are extras but legal balls', () => {
  const bye = bowl(createInnings(), { extraType: 'bye', extraRuns: 2 });
  assert.equal(bye.next.runs, 2);
  assert.equal(bye.next.legalBalls, 1);
  assert.equal(bye.facts.runsBat, 0);
  assert.equal(bye.facts.extras, 2);
  const lb = bowl(createInnings(), { extraType: 'legbye', extraRuns: 1 });
  assert.equal(lb.next.legalBalls, 1);
  assert.throws(() => bowl(createInnings(), { extraType: 'bye', extraRuns: 0 }), ScoringError);
});

test('wicket increments wickets, brings in next batter, no runs for bowled', () => {
  const { next, facts } = bowl(createInnings(), { wicket: { kind: 'bowled' } });
  assert.equal(next.wickets, 1);
  assert.equal(next.striker, 2, 'new batter (index 2) takes strike');
  assert.equal(next.nextBatter, 3);
  assert.equal(facts.playerOutIdx, 0);
  assert.throws(() => bowl(createInnings(), { wicket: { kind: 'caught' }, runsBat: 1 }), ScoringError);
});

test('run out of the non-striker removes the right batter', () => {
  const { next, facts } = bowl(createInnings(), { wicket: { kind: 'runout', playerOut: 'nonStriker' }, runsBat: 0 });
  assert.equal(facts.playerOutIdx, 1);
  assert.equal(next.striker, 0);
  assert.equal(next.nonStriker, 2);
});

test('strike rotates on odd runs and at the end of an over', () => {
  let s = createInnings();
  ({ next: s } = bowl(s, { runsBat: 1 }));
  assert.equal(s.striker, 1);
  ({ next: s } = bowl(s, { runsBat: 2 }));
  assert.equal(s.striker, 1);
  for (let i = 0; i < 4; i += 1) ({ next: s } = bowl(s, {}));
  // 6 legal balls done, odd run on ball 1 swapped once, end of over swaps again
  assert.equal(s.striker, 0);
});

test('over completes after SIX LEGAL balls, wides do not count', () => {
  let s = createInnings();
  ({ next: s } = bowl(s, { extraType: 'wide' }));
  for (let i = 0; i < 5; i += 1) ({ next: s } = bowl(s, {}));
  assert.equal(s.legalBalls, 5);
  assert.equal(formatOvers(s.legalBalls), '0.5');
  const last = bowl(s, {});
  assert.equal(last.facts.overComplete, true);
  assert.equal(last.facts.ballInOver, 6);
  assert.equal(last.next.deliveriesInOver, 0);
  // the next delivery belongs to over 2
  assert.equal(bowl(last.next, { extraType: 'wide' }).facts.over, 2);
});

test('over numbering and labels', () => {
  let s = createInnings();
  const overs = [];
  for (let i = 0; i < 13; i += 1) {
    const r = bowl(s, {});
    overs.push([r.facts.over, r.facts.ballInOver]);
    s = r.next;
  }
  assert.deepEqual(overs[0], [1, 1]);
  assert.deepEqual(overs[5], [1, 6]);
  assert.deepEqual(overs[6], [2, 1]);
  assert.deepEqual(overs[12], [3, 1]);
  assert.equal(formatOvers(27), '4.3');
});

test('run rate = runs * 6 / legal balls, 0 when no balls', () => {
  assert.equal(calcRunRate(0, 0), 0);
  assert.equal(calcRunRate(30, 24), 7.5);
  assert.equal(calcRunRate(7, 3), 14);
  assert.equal(calcRunRate(10, 7), 8.57);
});

test('innings ends: all out', () => {
  let s = createInnings();
  let last;
  for (let w = 0; w < 10; w += 1) {
    last = bowl(s, { wicket: { kind: 'bowled' } });
    s = last.next;
  }
  assert.equal(last.facts.inningsEnd, true);
  assert.equal(s.wickets, 10);
  assert.throws(() => bowl(s, {}), ScoringError, 'cannot bowl after all out');
});

test('innings ends: overs finished', () => {
  let s = createInnings();
  let last;
  for (let i = 0; i < 30; i += 1) {
    assert.equal(last ? last.facts.inningsEnd : false, false);
    last = bowl(s, {});
    s = last.next;
  }
  assert.equal(last.facts.inningsEnd, true);
  assert.equal(snapshot(s, RULES).overs, '5.0');
});

test('innings ends: chase target reached mid-over', () => {
  let s = createInnings({ target: 10 });
  ({ next: s } = bowl(s, { runsBat: 6 }));
  const r = bowl(s, { runsBat: 4 });
  assert.equal(r.facts.inningsEnd, true);
  const snap = snapshot(r.next, RULES);
  assert.equal(snap.runs, 10);
  assert.equal(snap.runsNeeded, 0);
});

test('snapshot reports required rate while chasing', () => {
  const s = { ...createInnings({ target: 31 }), runs: 1, legalBalls: 0 };
  const snap = snapshot(s, RULES);
  assert.equal(snap.runsNeeded, 30);
  assert.equal(snap.ballsRemaining, 30);
  assert.equal(snap.requiredRate, 6);
});

test('state is never mutated', () => {
  const s = createInnings();
  const copy = JSON.stringify(s);
  bowl(s, { runsBat: 6 });
  assert.equal(JSON.stringify(s), copy);
});

test('startedOvers: an over counts as started once ANY delivery (even a wide) is bowled', () => {
  let s = createInnings();
  assert.equal(startedOvers(s), 0);
  ({ next: s } = bowl(s, { extraType: 'wide' }));
  assert.equal(startedOvers(s), 1);
  for (let i = 0; i < 6; i += 1) ({ next: s } = bowl(s, {}));
  assert.equal(startedOvers(s), 1, 'over 1 finished, over 2 not started');
  ({ next: s } = bowl(s, { extraType: 'wide' }));
  assert.equal(startedOvers(s), 2, 'a wide starts over 2');
});

test('prediction buckets and points: exact 10, adjacent 3, far 0', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(40), '11+');
  assert.equal(predictionPoints('0-5', '0-5'), 10);
  assert.equal(predictionPoints('0-5', '6-10'), 3);
  assert.equal(predictionPoints('6-10', '11+'), 3);
  assert.equal(predictionPoints('6-10', '0-5'), 3);
  assert.equal(predictionPoints('0-5', '11+'), 0);
  assert.equal(predictionPoints('11+', '0-5'), 0);
});

test('normalizeBucket accepts common spellings and rejects junk', () => {
  assert.equal(normalizeBucket('0-5'), '0-5');
  assert.equal(normalizeBucket('0–5'), '0-5');
  assert.equal(normalizeBucket(' 6 - 10 '), '6-10');
  assert.equal(normalizeBucket('11+'), '11+');
  assert.equal(normalizeBucket('11 plus'), '11+');
  assert.equal(normalizeBucket(8), '6-10');
  assert.equal(normalizeBucket('12-20'), null);
  assert.equal(normalizeBucket(''), null);
  assert.equal(normalizeBucket(null), null);
  assert.equal(normalizeBucket({ $gt: '' }), null);
});
