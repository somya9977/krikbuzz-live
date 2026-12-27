'use strict';
process.env.NODE_ENV = 'test';
// End-to-end test of the REAL /ws and Socket.IO servers over real TCP, with the engine on an
// in-memory store (so no MongoDB is needed). Run in one process like the real server.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('ws');
const { io: ioClient } = require('socket.io-client');
const { MatchEngine } = require('../../src/services/matchEngine');
const registry = require('../../src/services/engineRegistry');
const { hub } = require('../../src/sockets/hub');
const { registerBusListeners } = require('../../src/sockets');
const { attachWebSocket } = require('../../src/sockets/wsServer');
const { attachSocketIo } = require('../../src/sockets/ioServer');
const { createRng } = require('../../src/utils/rng');
const { createMemoryStore } = require('../helpers/memoryStore');
const demo = require('../../src/config/demoMatch');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const publicOf = (b) => { const { engine, ...rest } = b; return rest; };

async function boot() {
  const store = createMemoryStore();
  const engine = new MatchEngine({ matchId: 'demo', teams: demo.teams, maxOvers: 5 }, { store, rng: createRng(5) });
  registry.clear();
  registry.register(engine);
  registerBusListeners();
  const deps = {
    hub,
    fetchBalls: async (id, after, limit) => store.balls.filter((b) => b.seq > after).slice(0, limit).map(publicOf),
    getLastSeq: async () => engine.lastSeq,
  };
  const server = http.createServer((req, res) => res.end('ok'));
  const ws = attachWebSocket(server, deps);
  const io = attachSocketIo(server, deps);
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  return { engine, store, port, close: async () => { ws.close(); io.close(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}

function connect(port, query) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
  const msgs = [];
  socket.on('message', (d) => msgs.push({ ...JSON.parse(d.toString()), _at: Date.now() }));
  const opened = new Promise((res, rej) => { socket.on('open', res); socket.on('error', rej); });
  return { socket, msgs, opened, balls: () => msgs.filter((m) => m.type === 'ball') };
}

test('/ws: live ball reaches a fan well within 1 second', async () => {
  const t = await boot();
  try {
    const c = connect(t.port, 'matchId=demo');
    await c.opened;
    await sleep(50);
    const t0 = Date.now();
    await t.engine.bowl();
    await sleep(100);
    assert.equal(c.balls().length, 1);
    assert.ok(c.balls()[0]._at - t0 < 1000);
    assert.equal(c.balls()[0].seq, 1);
    assert.equal(c.balls()[0].type, 'ball');
    assert.ok(c.balls()[0].score && c.balls()[0].commentary);
    c.socket.close();
  } finally { await t.close(); }
});

test('/ws: reconnect with ?since= replays every missed ball in order, then continues live', async () => {
  const t = await boot();
  try {
    const first = connect(t.port, 'matchId=demo&since=0');
    await first.opened;
    for (let i = 0; i < 5; i += 1) await t.engine.bowl();
    await sleep(80);
    assert.deepEqual(first.balls().map((b) => b.seq), [1, 2, 3, 4, 5]);
    first.socket.close(); // fan loses connection after seq 5
    await sleep(50);

    for (let i = 0; i < 7; i += 1) await t.engine.bowl(); // 7 balls missed (6..12)

    const second = connect(t.port, 'matchId=demo&since=5');
    await second.opened;
    // keep the match going while the fan is catching up
    const live = (async () => { for (let i = 0; i < 3; i += 1) { await t.engine.bowl(); await sleep(5); } })();
    await live;
    await sleep(150);
    const seqs = second.balls().map((b) => b.seq);
    assert.deepEqual(seqs, Array.from({ length: 10 }, (_, i) => i + 6), 'missed 6..12 then live 13..15, no dupes, no gaps');
    const sync = second.msgs.findIndex((m) => m.type === 'sync_complete');
    assert.ok(sync >= 0);
    second.socket.close();
  } finally { await t.close(); }
});

test('/ws: bad parameters are rejected with an error message', async () => {
  const t = await boot();
  try {
    for (const q of ['', 'matchId=nope', 'matchId=demo&since=abc', 'matchId=demo&since=-1']) {
      const c = connect(t.port, q);
      await c.opened;
      await sleep(80);
      assert.equal(c.msgs[0].type, 'error', q);
      c.socket.close();
    }
  } finally { await t.close(); }
});

test('50 concurrent /ws clients all get every ball within 1 second', async () => {
  const t = await boot();
  try {
    const clients = Array.from({ length: 50 }, () => connect(t.port, 'matchId=demo'));
    await Promise.all(clients.map((c) => c.opened));
    await sleep(100);
    const sentAt = [];
    for (let i = 0; i < 6; i += 1) { sentAt.push(Date.now()); await t.engine.bowl(); await sleep(30); }
    await sleep(300);
    let worst = 0;
    for (const c of clients) {
      const b = c.balls();
      assert.deepEqual(b.map((m) => m.seq), [1, 2, 3, 4, 5, 6]);
      b.forEach((m, i) => { worst = Math.max(worst, m._at - sentAt[i]); });
      c.socket.close();
    }
    assert.ok(worst < 1000, `worst delivery ${worst}ms`);
    console.log(`      (50 clients, worst delivery latency ${worst} ms)`);
  } finally { await t.close(); }
});

test('Socket.IO: same replay guarantee', async () => {
  const t = await boot();
  try {
    for (let i = 0; i < 4; i += 1) await t.engine.bowl();
    const client = ioClient(`http://127.0.0.1:${t.port}`, { query: { matchId: 'demo', since: 1 }, transports: ['websocket'] });
    const got = [];
    const events = [];
    client.on('ball', (b) => got.push(b.seq));
    client.on('sync_complete', () => events.push('sync'));
    await new Promise((r) => client.on('connect', r));
    await sleep(100);
    await t.engine.bowl();
    await sleep(100);
    assert.deepEqual(got, [2, 3, 4, 5]);
    assert.deepEqual(events, ['sync']);
    client.close();
  } finally { await t.close(); }
});

test('Socket.IO and /ws can be used at the same time on one server', async () => {
  const t = await boot();
  try {
    const raw = connect(t.port, 'matchId=demo');
    await raw.opened;
    const client = ioClient(`http://127.0.0.1:${t.port}`, { query: { matchId: 'demo' }, transports: ['websocket'] });
    const got = [];
    client.on('ball', (b) => got.push(b.seq));
    await new Promise((r) => client.on('connect', r));
    await sleep(60);
    await t.engine.bowl();
    await sleep(100);
    assert.deepEqual(got, [1]);
    assert.deepEqual(raw.balls().map((b) => b.seq), [1]);
    raw.socket.close();
    client.close();
  } finally { await t.close(); }
});
