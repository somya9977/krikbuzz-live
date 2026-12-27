'use strict';
// HTTP layer test: the REAL Express app, routes, middleware, validators and services,
// with only the Mongoose model methods replaced by in-memory fakes (no MongoDB in this sandbox).
// This proves the wiring and rules; the integration test (tests/integration) proves real MongoDB behaviour.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'unit-test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const models = require('../../src/models');
const { createApp } = require('../../src/app');
const registry = require('../../src/services/engineRegistry');
const predictionService = require('../../src/services/predictionService');
const { MatchEngine } = require('../../src/services/matchEngine');
const { createRng } = require('../../src/utils/rng');
const { createMemoryStore } = require('../helpers/memoryStore');
const demo = require('../../src/config/demoMatch');

const { User, Prediction, ChatMessage, Match, Ball } = models;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- fakes ----------
const db = { users: [], predictions: [], chats: [] };
let idCounter = 0;
const nextId = () => String(++idCounter).padStart(24, '0');
const store = createMemoryStore();
const engine = new MatchEngine({ matchId: 'demo', teams: demo.teams, maxOvers: 5 }, { store, rng: createRng(3) });
const matchDoc = { matchId: 'demo', title: demo.title, teams: demo.teams, maxOvers: 5, status: 'live', cycle: 1, innings: 1, battingTeam: 0, lastSeq: 0, score: null, lastResult: null };

function matches(doc, filter) {
  return Object.entries(filter).every(([k, v]) => {
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('$gt' in v) return doc[k] > v.$gt;
      if ('$gte' in v) return doc[k] >= v.$gte;
      if ('$lt' in v) return doc[k] < v.$lt;
      if ('$in' in v) return v.$in.map(String).includes(String(doc[k]));
    }
    return String(doc[k]) === String(v);
  });
}
function query(compute) {
  const q = { limitN: Infinity, selectPw: false };
  q.select = (s) => { if (typeof s === 'string' && s.includes('+passwordHash')) q.selectPw = true; return q; };
  q.sort = () => q;
  q.limit = (n) => { q.limitN = n; return q; };
  q.lean = () => q;
  q.then = (res, rej) => Promise.resolve().then(() => compute(q)).then(res, rej);
  return q;
}
const dup = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 });

User.exists = async (f) => (db.users.find((u) => matches(u, f)) ? { _id: 1 } : null);
User.create = async (d) => { const u = { _id: nextId(), ...d, createdAt: new Date() }; db.users.push(u); return u; };
User.findOne = (f) => query(() => db.users.find((u) => matches(u, f)) || null);
User.findById = (id) => query(() => db.users.find((u) => u._id === String(id)) || null);
User.find = (f) => query(() => db.users.filter((u) => matches(u, f)));
Match.find = () => query(() => [{ ...matchDoc, ...engine.getDisplay() }]);
Match.findOne = (f) => query(() => (f.matchId === 'demo' ? matchDoc : null));
Ball.find = (f) => query((q) => store.balls.filter((b) => matches(b, f)).slice(0, q.limitN).map(({ engine: _e, ...b }) => b));
Ball.aggregate = async (pipeline) => {
  const f = pipeline[0].$match;
  const rows = store.balls.filter((b) => matches(b, f));
  return rows.length ? [{ _id: null, runs: rows.reduce((s, b) => s + b.runs, 0) }] : [];
};
Prediction.create = async (d) => {
  if (db.predictions.some((p) => ['userId', 'matchId', 'cycle', 'innings', 'over'].every((k) => String(p[k]) === String(d[k])))) throw dup();
  const p = { _id: nextId(), status: 'pending', points: 0, actualRuns: null, actualBucket: null, createdAt: new Date(), ...d };
  db.predictions.push(p);
  return p;
};
Prediction.deleteOne = async (f) => { db.predictions = db.predictions.filter((p) => p._id !== f._id); };
Prediction.find = (f) => query(() => db.predictions.filter((p) => matches(p, f)));
Prediction.updateMany = async (f, u) => {
  const hit = db.predictions.filter((p) => matches(p, f));
  hit.forEach((p) => Object.assign(p, u.$set));
  return { modifiedCount: hit.length };
};
Prediction.aggregate = async (pipeline) => {
  const byUser = new Map();
  for (const p of db.predictions.filter((x) => matches(x, pipeline[0].$match))) {
    const r = byUser.get(p.userId) || { _id: p.userId, points: 0, predictions: 0, settled: 0, correct: 0 };
    r.points += p.points; r.predictions += 1;
    if (p.status === 'settled') { r.settled += 1; if (p.points === 10) r.correct += 1; }
    byUser.set(p.userId, r);
  }
  return [...byUser.values()].sort((a, b) => b.points - a.points || b.correct - a.correct);
};
ChatMessage.create = async (d) => { const m = { _id: nextId(), createdAt: new Date(), ...d }; db.chats.push(m); return m; };
ChatMessage.find = (f) => query((q) => db.chats.filter((m) => matches(m, f)).reverse().slice(0, q.limitN));

// ---------- server + helpers ----------
let base;
let server;
async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* not json */ }
  return { status: res.status, body: json, headers: res.headers };
}
const signup = async (n) => (await call('POST', '/api/auth/signup', { body: { name: `Fan ${n}`, email: `fan${n}@x.com`, password: 'secret123' } })).body;

test.before(async () => {
  registry.clear();
  registry.register(engine);
  predictionService.init();
  db.users.push({ _id: nextId(), name: 'Admin', email: 'admin@x.com', passwordHash: await bcrypt.hash('adminpass1', 4), role: 'admin' });
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));

// ---------- tests ----------
test('health and 404s', async () => {
  const h = await call('GET', '/api/health');
  assert.equal(h.status, 200);
  assert.ok(['ok', 'degraded'].includes(h.body.status));
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('GET', '/api/matches/nope/balls')).status, 404);
  assert.equal((await call('GET', '/api/matches/bad%20id!/balls')).status, 404);
});

test('M1 auth: signup, duplicate, validation, injection, login, roles', async () => {
  const s = await call('POST', '/api/auth/signup', { body: { name: 'Asha', email: 'Asha@Example.com', password: 'secret123' } });
  assert.equal(s.status, 201);
  assert.equal(s.body.user.role, 'fan');
  assert.equal(s.body.user.email, 'asha@example.com');
  assert.ok(s.body.token && !JSON.stringify(s.body).includes('passwordHash'));

  assert.equal((await call('POST', '/api/auth/signup', { body: { name: 'Asha', email: 'asha@example.com', password: 'secret123' } })).status, 409);
  assert.equal((await call('POST', '/api/auth/signup', { body: { name: 'A', email: 'bad', password: '1' } })).status, 400);
  assert.equal((await call('POST', '/api/auth/signup', { body: { name: 'Hacker', email: 'h@x.com', password: 'secret123', role: 'admin' } })).body.user.role, 'fan', 'cannot self-promote');
  assert.equal((await call('POST', '/api/auth/login', { body: { email: { $gt: '' }, password: { $gt: '' } } })).status, 400, 'NoSQL injection rejected');
  assert.equal((await call('POST', '/api/auth/signup', { raw: '{bad json', body: {} })).status, 400);

  const l = await call('POST', '/api/auth/login', { body: { email: 'ASHA@example.com', password: 'secret123' } });
  assert.equal(l.status, 200);
  assert.ok(l.body.token);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'asha@example.com', password: 'wrong' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'ghost@example.com', password: 'wrong' } })).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: l.body.token })).body.user.email, 'asha@example.com');
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: 'garbage' })).status, 401);
});

test('M2/M3 balls endpoint: ordered, since filter, headers, validation', async () => {
  for (let i = 0; i < 8; i += 1) await engine.bowl();
  const all = await call('GET', '/api/matches/demo/balls?since=0');
  assert.equal(all.status, 200);
  assert.ok(Array.isArray(all.body.balls));
  assert.deepEqual(all.body.balls.map((b) => b.seq), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(all.headers.get('x-last-seq'), '8');
  assert.equal(all.body.balls[0].engine, undefined, 'internal state never leaks');
  assert.deepEqual((await call('GET', '/api/matches/demo/balls?since=6')).body.balls.map((b) => b.seq), [7, 8]);
  assert.deepEqual((await call('GET', '/api/matches/demo/balls')).body.balls.length, 8);
  assert.equal((await call('GET', '/api/matches/demo/balls?since=abc')).status, 400);
  assert.equal((await call('GET', '/api/matches/demo/balls?since=-1')).status, 400);
  const list = await call('GET', '/api/matches');
  assert.equal(list.body[0].id, 'demo');
  assert.equal(list.body[0].lastSeq, 8);
  assert.ok(list.body[0].score.overs);
});

test('simulate: admin only, forced outcomes, validation', async () => {
  const fan = await signup('sim');
  const admin = (await call('POST', '/api/auth/login', { body: { email: 'admin@x.com', password: 'adminpass1' } })).body;
  assert.equal((await call('POST', '/api/matches/demo/simulate')).status, 401);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: fan.token, body: {} })).status, 403);
  const before = engine.lastSeq;
  const r = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { balls: 3 } });
  assert.equal(r.status, 201);
  assert.equal(r.body.generated, 3);
  assert.deepEqual(r.body.balls.map((b) => b.seq), [before + 1, before + 2, before + 3]);
  const six = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { outcome: { runsBat: 6 } } });
  assert.equal(six.body.balls[0].runs, 6);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { outcome: { extraType: 'wide', runsBat: 3 } } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { balls: 0 } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { balls: 2, outcome: { runsBat: 1 } } })).status, 400);
  assert.equal((await call('POST', '/api/matches/nope/simulate', { token: admin.token, body: {} })).status, 404);
});

test('M4 predictions: lock, one per over, settle 10/3/0, leaderboard', async () => {
  const admin = (await call('POST', '/api/auth/login', { body: { email: 'admin@x.com', password: 'adminpass1' } })).body;
  // fresh engine state for a clean over boundary
  // bring the match to the start of an over (no deliveries in the next over yet)
  while (engine.ctx.state.deliveriesInOver !== 0) await engine.bowl({});
  const win = engine.getWindow();
  const target = win.firstOpenOver;

  const a = await signup('pa'); const b = await signup('pb'); const c = await signup('pc');

  assert.equal((await call('POST', '/api/matches/demo/predictions', { body: { bucket: '0-5' } })).status, 401);
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: a.token, body: { bucket: '12-20' } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: a.token, body: {} })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: a.token, body: { bucket: '0-5', over: 99 } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: a.token, body: { bucket: '0-5', over: Math.max(1, win.startedOvers) } })).status, win.startedOvers === 0 ? 201 : 409, 'started over is locked');

  // a: exact(11+), b: adjacent(6-10), c: far(0-5). We force the over to score 12 runs.
  const pa = await call('POST', '/api/matches/demo/predictions', { token: a.token, body: { over: target, bucket: '11+' } });
  assert.equal(pa.status, 201);
  assert.equal(pa.body.prediction.over, target);
  assert.equal(pa.body.prediction.status, 'pending');
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: a.token, body: { over: target, bucket: '0-5' } })).status, 409, 'one per over');
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: b.token, body: { bucket: '6–10' } })).status, 201, 'default over = next open over, en dash accepted');
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: c.token, body: { prediction: '0-5' } })).status, 201, 'alias field accepted');

  // over starts: later predictions are refused
  await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { outcome: { runsBat: 6 } } });
  assert.equal((await call('POST', '/api/matches/demo/predictions', { token: signup && (await signup('late')).token, body: { over: target, bucket: '0-5' } })).status, 409, 'locked once the over has started');

  // finish the over: 6 + 6 + 0 + 0 + 0 + 0 = 12 runs => bucket 11+
  for (const o of [{ runsBat: 6 }, {}, {}, {}, {}]) await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { outcome: o } });
  await sleep(100);

  const mine = (await call('GET', '/api/matches/demo/predictions/me', { token: a.token })).body;
  assert.equal(mine[0].status, 'settled');
  assert.equal(mine[0].actualRuns, 12);
  assert.equal(mine[0].actualBucket, '11+');
  assert.equal(mine[0].points, 10);
  assert.equal((await call('GET', '/api/matches/demo/predictions/me', { token: b.token })).body[0].points, 3);
  assert.equal((await call('GET', '/api/matches/demo/predictions/me', { token: c.token })).body[0].points, 0);

  const lb = await call('GET', '/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  assert.deepEqual(lb.body.map((r) => [r.name, r.points, r.rank]), [['Fan pa', 10, 1], ['Fan pb', 3, 2], ['Fan pc', 0, 3]]);
});

test('M5 chat: 201, abusive => 422, 6th message in 10s => 429, history', async () => {
  const u = await signup('chat1');
  const other = await signup('chat2');
  const ok = await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: 'What a delivery!' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.message.text, 'What a delivery!');
  assert.equal(ok.body.message.name, 'Fan chat1');
  assert.equal((await call('POST', '/api/matches/demo/chat', { body: { message: 'hi' } })).status, 401);
  assert.equal((await call('POST', '/api/matches/demo/chat', { token: other.token, body: { message: '' } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/chat', { token: other.token, body: { text: 'alias works' } })).status, 201);

  const abusive = await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: 'you are a stupid idiot' } });
  assert.equal(abusive.status, 422);
  assert.equal(abusive.body.error.code, 'MESSAGE_REJECTED');
  assert.ok(!db.chats.some((m) => /idiot/.test(m.text)), 'abusive text is never stored');

  // u has used 2 attempts so far; 3 more are allowed, then blocked
  for (let i = 0; i < 3; i += 1) assert.equal((await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: `msg ${i}` } })).status, 201);
  const blocked = await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: 'one too many' } });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  assert.equal((await call('POST', '/api/matches/demo/chat', { token: other.token, body: { message: 'still fine' } })).status, 201, 'limit is per user');

  const hist = await call('GET', '/api/matches/demo/chat?limit=3');
  assert.equal(hist.status, 200);
  assert.equal(hist.body.length, 3);
});

test('M6 ask: answers from data, refuses what it cannot know (no Gemini key => rules)', async () => {
  const q = (question) => call('POST', '/api/matches/demo/ask', { body: { question } });
  const score = await q('What is the current score?');
  assert.equal(score.status, 200);
  assert.equal(score.body.answerable, true);
  assert.equal(score.body.source, 'rules');
  assert.ok(score.body.answer.includes(`${engine.getDisplay().score.runs}/${engine.getDisplay().score.wickets}`));
  assert.equal(score.body.asOfSeq, engine.lastSeq);
  for (const bad of ['How many runs did Virat Kohli score?', 'Who will win the World Cup?', 'What is the weather?']) {
    const r = await q(bad);
    assert.equal(r.status, 200);
    assert.equal(r.body.answerable, false, bad);
  }
  assert.equal((await call('POST', '/api/matches/demo/ask', { body: { question: '' } })).status, 400);
  assert.equal((await call('POST', '/api/matches/demo/ask', { body: { q: 'what is the run rate' } })).status, 200, 'alias q accepted');
  assert.equal((await call('POST', '/api/matches/nope/ask', { body: { question: 'score?' } })).status, 404);
});