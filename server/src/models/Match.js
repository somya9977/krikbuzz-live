'use strict';
const { Schema, model } = require('mongoose');

const teamSchema = new Schema(
  { name: String, shortName: String, players: [String] },
  { _id: false }
);

/**
 * One document per match. Most of it is a CACHE of the latest ball (score, cycle...)
 * so GET /api/matches is one cheap read. The balls collection is the real source of truth.
 */
const matchSchema = new Schema(
  {
    matchId: { type: String, required: true, unique: true, trim: true }, // "demo"
    title: { type: String, required: true },
    maxOvers: { type: Number, required: true },
    teams: { type: [teamSchema], validate: (v) => v.length === 2 },
    status: { type: String, enum: ['scheduled', 'live', 'completed'], default: 'live' },
    cycle: { type: Number, default: 1 }, // the demo match loops; each loop is a new "cycle"
    innings: { type: Number, default: 1 },
    battingTeam: { type: Number, default: 0 },
    lastSeq: { type: Number, default: 0 },
    score: { type: Schema.Types.Mixed, default: null },
    lastResult: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = model('Match', matchSchema);
