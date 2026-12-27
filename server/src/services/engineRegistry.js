'use strict';
// Simple lookup: matchId -> running MatchEngine. Filled once at boot.
const engines = new Map();

module.exports = {
  register: (engine) => engines.set(engine.matchId, engine),
  get: (matchId) => engines.get(matchId),
  has: (matchId) => engines.has(matchId),
  all: () => [...engines.values()],
  clear: () => engines.clear(),
};
