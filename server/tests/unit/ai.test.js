'use strict';
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { localCheck } = require('../../src/services/moderationService');
const { buildFacts } = require('../../src/services/matchStats');
const { answerFromRules, REFUSAL } = require('../../src/services/askRules');
const { numbersAreGrounded } = require('../../src/services/askService');
const { acceptLine, factsFor } = require('../../src/services/commentaryService');
const { SlidingWindowLimiter } = require('../../src/utils/rateLimiter');
const { MatchEngine } = require('../../src/services/matchEngine');
const { createRng } = require('../../src/utils/rng');
const { createMemoryStore } = require('../helpers/memoryStore');
const demo = require('../../src/config/demoMatch');

test('moderation: abusive messages are caught, normal cricket talk passes', () => {
  const bad = ['you are a stupid idiot', 'f u c k you', 'fuuuuck this team', 'what a ch00tiya umpire', 'I will kill you',
    'madarchod bowler', 'go die', 'sh1t team', 'kill yourself', 'tu pagal kutta hai', 'u r trash'];
  for (const m of bad) assert.equal(localCheck(m).abusive, true, m);
  const good = ['What a shot! Six!', 'Great over from the bowler', 'class act from Aarav Nair', 'This is a classic match',
    'Come on Krik Kings!!!', 'Bad ball, but he got away with it', 'The assistant coach should assess the pitch', 'waah kya khel hai'];
  for (const m of good) assert.equal(localCheck(m).abusive, false, m);
});

test('rate limiter: 5 per 10s, then blocked, then free again after the window', () => {
  const l = new SlidingWindowLimiter({ max: 5, windowMs: 10_000 });
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.equal(l.hit('u1', t0 + i * 100).allowed, true);
  const blocked = l.hit('u1', t0 + 600);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 9000 && blocked.retryAfterMs <= 10_000);
  assert.equal(l.hit('u2', t0 + 600).allowed, true, 'other users are not affected');
  assert.equal(l.hit('u1', t0 + 10_001).allowed, true, 'first hit has left the window');
  l.stop();
});

async function playedBalls(n, forced = []) {
  const store = createMemoryStore();
  const engine = new MatchEngine({ matchId: 'demo', teams: demo.teams, maxOvers: 5 }, { store, rng: createRng(11) });
  for (let i = 0; i < n; i += 1) await engine.bowl(forced[i]);
  const balls = store.balls.map(({ engine: _e, ...b }) => b);
  return { engine, balls, facts: buildFacts({ title: 'Demo', teams: engine.teams, maxOvers: 5, display: engine.getDisplay(), lastResult: null, balls }) };
}

test('facts: batter/bowler/extras totals match the deliveries', async () => {
  const { facts, balls } = await playedBalls(40, [{ runsBat: 4 }, { runsBat: 6 }, { extraType: 'wide' }, { extraType: 'noball', runsBat: 2 }]);
  const inn = facts.innings[0];
  assert.equal(inn.batters.reduce((s, b) => s + b.runs, 0) + inn.extras.total, inn.runs);
  assert.equal(inn.bowlers.reduce((s, b) => s + b.wickets, 0) <= inn.wickets, true);
  assert.ok(inn.fours >= 1 && inn.sixes >= 1);
  assert.equal(facts.ballsRecorded, balls.length);
  assert.ok(facts.lastBalls.length === 12);
});

test('ask rules: answers from data, refuses the rest', async () => {
  const { facts } = await playedBalls(20, [{ runsBat: 6 }]);
  const ans = (q) => answerFromRules(q, facts);
  const score = ans('What is the current score?');
  assert.equal(score.answerable, true);
  assert.ok(score.answer.includes(facts.now.score));
  assert.equal(ans('what is the run rate').answerable, true);
  assert.equal(ans('who is the top scorer').answerable, true);
  assert.equal(ans('how many sixes so far').answerable, true);
  assert.equal(ans('how many runs did Aarav Nair score').answerable, true);
  // must refuse
  for (const q of ['How many runs did Virat Kohli score?', 'Who will win this match?', 'What is the weather today?',
    'Tell me about the IPL 2019 final', 'What is the capital of France?', 'Write me a poem']) {
    const r = ans(q);
    assert.equal(r.answerable, false, q);
    assert.equal(r.answer, REFUSAL, q);
  }
});

test('ask guard: an answer with an invented number is rejected', async () => {
  const { facts } = await playedBalls(20);
  assert.equal(numbersAreGrounded(`The score is ${facts.now.score}.`, facts), true);
  assert.equal(numbersAreGrounded('Aarav Nair has scored 187 runs.', facts), false);
  assert.equal(numbersAreGrounded('There are no numbers here.', facts), true);
});

test('commentary guard: accepts clean lines, rejects invented numbers / junk', async () => {
  const { balls } = await playedBalls(3, [{ runsBat: 4 }]);
  const f = factsFor(balls[0]);
  assert.ok(acceptLine('Cracked through the covers for four, beautiful timing!', f));
  assert.equal(acceptLine('That is his 50th boundary of the season!', f), null);
  assert.equal(acceptLine('ok', f), null);
  assert.equal(acceptLine(42, f), null);
  assert.equal(acceptLine('x'.repeat(300), f), null);
});

test('gemini client: parses JSON, times out, trips the circuit breaker on 429, flags safety blocks', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  for (const k of Object.keys(require.cache)) if (/src[\\/](config|services[\\/]geminiClient)/.test(k)) delete require.cache[k];
  const gemini = require('../../src/services/geminiClient');
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '```json\n{"a":1}\n```' }] } }] }) });
    assert.deepEqual(await gemini.generateJson({ system: 's', prompt: 'p' }), { a: 1 });

    globalThis.fetch = async () => ({ ok: true, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) });
    await assert.rejects(() => gemini.generateJson({ system: 's', prompt: 'p' }), (e) => e.blocked === true);

    globalThis.fetch = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
    await assert.rejects(() => gemini.generateJson({ system: 's', prompt: 'p', timeoutMs: 30 }), (e) => e.timeout === true);

    let calls = 0;
    globalThis.fetch = async () => { calls += 1; return { ok: false, status: 429 }; };
    await assert.rejects(() => gemini.generateJson({ system: 's', prompt: 'p' }), (e) => e.status === 429);
    assert.equal(gemini.isAvailable(), false, 'breaker open');
    await assert.rejects(() => gemini.generateJson({ system: 's', prompt: 'p' }), (e) => e.cooling === true);
    assert.equal(calls, 1, 'no second HTTP call while cooling down');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
    for (const k of Object.keys(require.cache)) if (/src[\\/](config|services[\\/]geminiClient)/.test(k)) delete require.cache[k];
  }
});
