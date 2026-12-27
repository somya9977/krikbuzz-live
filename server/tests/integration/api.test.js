'use strict';
/**
 * Full end-to-end test against a REAL MongoDB (local or a throw-away Atlas database).
 *   MONGODB_URI_TEST="mongodb://127.0.0.1:27017/krikbuzz_test" npm run test:integration
 * WARNING: it DROPS that database first. Skipped automatically when the variable is not set.
 */
const uri = process.env.MONGODB_URI_TEST;
const test = require('node:test');
const assert = require('node:assert/strict');

if (!uri) {
  test('integration tests skipped (set MONGODB_URI_TEST to run them)', { skip: true }, () => {});
} else {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'integration-secret';
  process.env.SIMULATOR_ENABLED = 'false'; // we drive the match with /simulate so the test is deterministic
  process.env.ADMIN_EMAIL = 'admin@test.dev';
  process.env.ADMIN_PASSWORD = 'AdminPass123';
  process.env.DEMO_OVERS = '5';

  const mongoose = require('mongoose');
  const WebSocket = require('ws');
  const { start } = require('../../src/server');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let app;
  let base;
  const call = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };

  test.before(async () => {
    await mongoose.connect(uri);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    app = await start({ port: 0, mongoUri: uri });
    base = `http://127.0.0.1:${app.port}`;
  });
  test.after(async () => { await app.close(); });

  test('health, demo match, admin login', async () => {
    assert.equal((await call('GET', '/api/health')).body.db, 'connected');
    const list = await call('GET', '/api/matches');
    assert.equal(list.body[0].id, 'demo');
    assert.equal((await call('POST', '/api/auth/login', { body: { email: 'admin@test.dev', password: 'AdminPass123' } })).body.user.role, 'admin');
  });

  test('sequence numbers, scoring, replay over /ws and predictions on real MongoDB', async () => {
    const admin = (await call('POST', '/api/auth/login', { body: { email: 'admin@test.dev', password: 'AdminPass123' } })).body;
    const fan = (await call('POST', '/api/auth/signup', { body: { name: 'Fan One', email: 'f1@test.dev', password: 'secret123' } })).body;
    assert.equal((await call('POST', '/api/auth/signup', { body: { name: 'Fan One', email: 'f1@test.dev', password: 'secret123' } })).status, 409);
    assert.equal((await call('POST', '/api/matches/demo/simulate', { token: fan.token, body: {} })).status, 403);

    const first = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { balls: 4 } });
    assert.deepEqual(first.body.balls.map((b) => b.seq), [1, 2, 3, 4]);

    // predict the next over (over 1 has started, so over 2)
    assert.equal((await call('POST', '/api/matches/demo/predictions', { token: fan.token, body: { over: 1, bucket: '0-5' } })).status, 409);
    const p = await call('POST', '/api/matches/demo/predictions', { token: fan.token, body: { over: 2, bucket: '6-10' } });
    assert.equal(p.status, 201);
    assert.equal((await call('POST', '/api/matches/demo/predictions', { token: fan.token, body: { over: 2, bucket: '0-5' } })).status, 409);

    // finish over 1 and play over 2 with exactly 8 runs
    await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { balls: 2 } });
    for (const o of [{ runsBat: 4 }, { runsBat: 4 }, {}, {}, {}, {}]) {
      await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { outcome: o } });
    }
    await sleep(500);
    const lb = await call('GET', '/api/matches/demo/leaderboard');
    assert.equal(lb.body[0].name, 'Fan One');
    assert.equal(lb.body[0].points, 10);

    // reconnect replay over a real WebSocket
    const msgs = [];
    const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?matchId=demo&since=3`);
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    await sleep(500);
    const seqs = msgs.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.equal(seqs[0], 4);
    assert.deepEqual(seqs, Array.from({ length: seqs.length }, (_, i) => i + 4));
    ws.close();

    const rest = await call('GET', '/api/matches/demo/balls?since=3');
    assert.deepEqual(rest.body.balls.map((b) => b.seq), seqs);
  });

  test('chat: 422 abusive, 429 flood', async () => {
    const u = (await call('POST', '/api/auth/signup', { body: { name: 'Chatter', email: 'c@test.dev', password: 'secret123' } })).body;
    assert.equal((await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: 'you stupid idiot' } })).status, 422);
    for (let i = 0; i < 4; i += 1) assert.equal((await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: `hello ${i}` } })).status, 201);
    assert.equal((await call('POST', '/api/matches/demo/chat', { token: u.token, body: { message: 'flood' } })).status, 429);
  });
}