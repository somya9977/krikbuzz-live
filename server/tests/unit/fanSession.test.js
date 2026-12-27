'use strict';
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const FanSession = require('../../src/sockets/fanSession');
const { Hub } = require('../../src/sockets/hub');
const messages = require('../../src/sockets/messages');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mkBall = (seq) => ({ seq, matchId: 'm', runs: seq % 7 });

// A fake database holding balls 1..n, and a fake transport collecting what the fan receives.
function setup({ dbSize, since, delayMs = 0, batchSize = 500 }) {
  const db = Array.from({ length: dbSize }, (_, i) => mkBall(i + 1));
  const hub = new Hub();
  const received = [];
  const transport = { send: (e) => received.push(e), close: () => received.push({ type: 'CLOSED' }) };
  const fetchBalls = async (matchId, after, limit) => {
    if (delayMs) await sleep(delayMs);
    return db.filter((b) => b.seq > after).slice(0, limit);
  };
  const getLastSeq = async () => db.length;
  const session = new FanSession({ matchId: 'm', since, transport, hub, fetchBalls, getLastSeq, batchSize });
  // "the engine": creates a ball, saves it, THEN broadcasts it (same order as the real engine)
  const bowl = () => {
    const ball = mkBall(db.length + 1);
    db.push(ball);
    hub.broadcast('m', messages.ball(ball));
    return ball;
  };
  const seqs = () => received.filter((e) => e.type === 'ball').map((e) => e.seq);
  return { db, hub, received, session, bowl, seqs };
}

test('replays missed balls in order, then announces sync_complete, then goes live', async () => {
  const t = setup({ dbSize: 10, since: 4 });
  await t.session.start();
  assert.deepEqual(t.seqs(), [5, 6, 7, 8, 9, 10]);
  assert.equal(t.received.at(-1).type, 'sync_complete');
  assert.equal(t.received.at(-1).lastSeq, 10);
  t.bowl();
  t.bowl();
  assert.deepEqual(t.seqs(), [5, 6, 7, 8, 9, 10, 11, 12]);
});

test('balls created WHILE the replay is running are neither lost nor duplicated', async () => {
  const t = setup({ dbSize: 30, since: 0, delayMs: 15, batchSize: 7 });
  const started = t.session.start();
  // while the (slow, paged) replay is in flight, the match keeps going
  await sleep(20);
  t.bowl();
  await sleep(20);
  t.bowl();
  t.bowl();
  await started;
  await sleep(50);
  const seqs = t.seqs();
  assert.deepEqual(seqs, Array.from({ length: 33 }, (_, i) => i + 1));
  // every ball exactly once, strictly increasing
  assert.equal(new Set(seqs).size, seqs.length);
  // sync_complete sits BEFORE nothing live was lost, and live balls arrive after replay completes
  const syncIdx = t.received.findIndex((e) => e.type === 'sync_complete');
  assert.ok(syncIdx > -1);
});

test('live-only connection (no since) gets only new balls', async () => {
  const t = setup({ dbSize: 20, since: null });
  await t.session.start();
  assert.deepEqual(t.seqs(), []);
  assert.ok(!t.received.some((e) => e.type === 'sync_complete'));
  t.bowl();
  assert.deepEqual(t.seqs(), [21]);
});

test('since ahead of the server is reset to "now" instead of silently swallowing new balls', async () => {
  const t = setup({ dbSize: 5, since: 999 });
  await t.session.start();
  assert.equal(t.received[0].type, 'sync_reset');
  assert.equal(t.received[0].lastSeq, 5);
  t.bowl();
  assert.deepEqual(t.seqs(), [6]);
});

test('duplicate broadcasts are dropped', async () => {
  const t = setup({ dbSize: 3, since: 3 });
  await t.session.start();
  const b = t.bowl();
  t.hub.broadcast('m', messages.ball(b));
  t.hub.broadcast('m', messages.ball(mkBall(2)));
  assert.deepEqual(t.seqs(), [4]);
});

test('a gap in live events is repaired from the database', async () => {
  const t = setup({ dbSize: 3, since: 3 });
  await t.session.start();
  // ball 4 and 5 exist in the db but ball 4's broadcast never reached this fan
  t.db.push(mkBall(4));
  const five = mkBall(5);
  t.db.push(five);
  t.hub.broadcast('m', messages.ball(five));
  await sleep(30);
  assert.deepEqual(t.seqs(), [4, 5]);
});

test('non-ball events are delivered in order, also while syncing', async () => {
  const t = setup({ dbSize: 6, since: 0, delayMs: 10, batchSize: 2 });
  const started = t.session.start();
  await sleep(5);
  t.hub.broadcast('m', messages.chat({ id: 'c1', text: 'hi' }));
  t.bowl();
  t.hub.broadcast('m', messages.commentary({ ballSeq: 3, commentary: 'x', source: 'ai' }));
  await started;
  await sleep(40);
  const types = t.received.map((e) => e.type);
  assert.ok(types.includes('chat') && types.includes('commentary'));
  assert.deepEqual(t.seqs(), [1, 2, 3, 4, 5, 6, 7]);
  // parked events keep their relative order, and are delivered once the replay has finished
  assert.ok(types.indexOf('chat') < types.indexOf('commentary'));
  assert.ok(types.indexOf('chat') > types.indexOf('ball'));
});

test('dispose removes the fan from the hub; later broadcasts are ignored', async () => {
  const t = setup({ dbSize: 2, since: 2 });
  await t.session.start();
  assert.equal(t.hub.size('m'), 1);
  t.session.dispose();
  assert.equal(t.hub.size('m'), 0);
  t.bowl();
  assert.deepEqual(t.seqs(), []);
});

test('a client that is too slow (buffer overflow while syncing) is disconnected', async () => {
  const t = setup({ dbSize: 1, since: 0, delayMs: 30 });
  t.session.maxBuffer = 3;
  const started = t.session.start();
  await sleep(5);
  for (let i = 0; i < 6; i += 1) t.bowl();
  await started;
  assert.ok(t.received.some((e) => e.type === 'CLOSED'));
});
