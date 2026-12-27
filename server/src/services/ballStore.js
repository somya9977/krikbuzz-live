'use strict';
/**
 * The ONLY place the match engine touches MongoDB.
 * The engine receives a "store" object with these methods, so tests can pass an in-memory
 * version and run the whole engine without a database.
 */
const { Ball, Match, Prediction } = require('../models');

const mongoStore = {
  // Newest ball (with the hidden engine state) -> lets us resume exactly where we stopped.
  async loadLastBall(matchId) {
    return Ball.findOne({ matchId }).sort({ seq: -1 }).select('+engine').lean();
  },

  async loadLastResult(matchId) {
    const ball = await Ball.findOne({ matchId, matchEnd: true }).sort({ seq: -1 }).select('result').lean();
    return ball ? ball.result : null;
  },

  // The unique index on (matchId, seq) makes a duplicate sequence number impossible.
  async insertBall(doc) {
    const created = await Ball.create(doc);
    return created.toObject();
  },

  async updateMatchCache(matchId, fields) {
    await Match.updateOne({ matchId }, { $set: fields });
  },

  // Keeps the free Atlas tier from filling up: drop data of cycles older than `keepFromCycle`.
  async pruneOldCycles(matchId, keepFromCycle) {
    const balls = await Ball.deleteMany({ matchId, cycle: { $lt: keepFromCycle } });
    await Prediction.deleteMany({ matchId, cycle: { $lt: keepFromCycle } });
    return balls.deletedCount;
  },
};

module.exports = { mongoStore };
