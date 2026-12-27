'use strict';
const ApiError = require('../utils/ApiError');
const { requireEngine } = require('./matchService');

/**
 * Admin tool: bowl extra balls right now (same engine, same rules, same broadcast as the automatic ones).
 *   { }                          -> 1 random ball
 *   { balls: 6 }                 -> 6 random balls
 *   { outcome: { runsBat: 6 } }  -> force one specific delivery (handy for testing wides, wickets, ...)
 */
async function simulate(matchId, { balls = 1, outcome } = {}) {
  const engine = requireEngine(matchId);
  if (outcome && balls !== 1) {
    throw ApiError.badRequest('INVALID_SIMULATION', 'A forced outcome can only be used with balls = 1');
  }
  const created = [];
  for (let i = 0; i < balls; i += 1) {
    created.push(await engine.bowl(outcome)); // eslint-disable-line no-await-in-loop
  }
  const display = engine.getDisplay();
  return { matchId, generated: created.length, balls: created, score: display.score, lastSeq: display.lastSeq };
}

module.exports = { simulate };
