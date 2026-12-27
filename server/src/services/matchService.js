'use strict';
const { Match, Ball } = require('../models');
const ApiError = require('../utils/ApiError');
const registry = require('./engineRegistry');
const demoMatch = require('../config/demoMatch');
const env = require('../config/env');
const { publicMatch, publicBall } = require('../utils/serializers');

/** Create the always-on demo match the first time the server boots against an empty database. */
async function ensureDemoMatch() {
  await Match.updateOne(
    { matchId: demoMatch.matchId },
    {
      $setOnInsert: {
        matchId: demoMatch.matchId,
        title: demoMatch.title,
        teams: demoMatch.teams,
        maxOvers: env.simulator.demoOvers,
        status: 'live',
      },
    },
    { upsert: true }
  );
}

async function listMatches() {
  const docs = await Match.find().sort({ createdAt: 1 }).lean();
  return docs.map((m) => publicMatch(m, registry.get(m.matchId)?.getDisplay()));
}

async function getMatch(matchId) {
  const doc = await Match.findOne({ matchId }).lean();
  if (!doc) throw ApiError.notFound('MATCH_NOT_FOUND', `Match "${matchId}" does not exist`);
  return publicMatch(doc, registry.get(matchId)?.getDisplay());
}

/** Throws 404 unless the match exists (and has a running engine). Returns the engine. */
function requireEngine(matchId) {
  const engine = registry.get(matchId);
  if (!engine) throw ApiError.notFound('MATCH_NOT_FOUND', `Match "${matchId}" does not exist`);
  return engine;
}

/** Balls with seq > afterSeq, oldest first. Used by REST and by the reconnect replay. */
async function getBallsAfter(matchId, afterSeq, limit) {
  const docs = await Ball.find({ matchId, seq: { $gt: afterSeq } })
    .sort({ seq: 1 })
    .limit(limit)
    .select('-engine -__v')
    .lean();
  return docs.map(publicBall);
}

module.exports = { ensureDemoMatch, listMatches, getMatch, requireEngine, getBallsAfter };
