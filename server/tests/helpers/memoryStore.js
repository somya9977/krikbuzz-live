'use strict';
// In-memory replacement for src/services/ballStore.js so the engine can be tested without MongoDB.
function createMemoryStore() {
  const balls = [];
  const state = { cache: {}, pruned: [], failNextInsert: false };
  return {
    balls,
    state,
    async loadLastBall() {
      return balls.length ? structuredClone(balls[balls.length - 1]) : null;
    },
    async loadLastResult() {
      const ended = [...balls].reverse().find((b) => b.matchEnd);
      return ended ? ended.result : null;
    },
    async insertBall(doc) {
      if (state.failNextInsert) {
        state.failNextInsert = false;
        throw new Error('simulated database failure');
      }
      if (balls.some((b) => b.seq === doc.seq)) throw new Error('E11000 duplicate key');
      const saved = { ...structuredClone(doc), createdAt: new Date() };
      balls.push(saved);
      return structuredClone(saved);
    },
    async updateMatchCache(matchId, fields) {
      state.cache = { ...state.cache, ...fields };
    },
    async pruneOldCycles(matchId, keepFromCycle) {
      state.pruned.push(keepFromCycle);
      return 0;
    },
  };
}
module.exports = { createMemoryStore };
