'use strict';
const { Schema, model } = require('mongoose');
const { BUCKETS } = require('../utils/cricket');

const predictionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true }, // the over being predicted (1-based)
    bucket: { type: String, enum: BUCKETS, required: true },
    status: { type: String, enum: ['pending', 'settled', 'void'], default: 'pending' },
    points: { type: Number, default: 0 },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
  },
  { timestamps: true }
);

// "One prediction per user per over" is enforced by the DATABASE, not just by our code.
predictionSchema.index({ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, userId: 1 });

module.exports = model('Prediction', predictionSchema);
