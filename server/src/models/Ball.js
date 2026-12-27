'use strict';
const { Schema, model } = require('mongoose');

const scoreSchema = new Schema(
  {
    runs: Number,
    wickets: Number,
    legalBalls: Number,
    overs: String, // "4.3"
    runRate: Number,
    target: { type: Number, default: null },
    runsNeeded: { type: Number, default: null },
    ballsRemaining: Number,
    requiredRate: { type: Number, default: null },
  },
  { _id: false }
);

/**
 * ONE DELIVERY. `seq` is the unique, ever-increasing number the whole real-time design depends on.
 * It never resets, not even when the demo match loops (that is what `cycle` is for).
 */
const ballSchema = new Schema(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: Number, required: true }, // index into match.teams
    over: { type: Number, required: true }, // 1-based over this delivery belongs to
    ballInOver: { type: Number, required: true }, // legal balls bowled in the over, including this one
    overBall: { type: String, required: true }, // display label, e.g. "4.3"
    legal: { type: Boolean, required: true },

    batter: String,
    nonStriker: String,
    bowler: String,

    runs: { type: Number, required: true }, // TOTAL runs added by this delivery (bat + extras)
    runsBat: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
    extraType: { type: String, enum: ['none', 'wide', 'noball', 'bye', 'legbye'], default: 'none' },

    wicket: { type: Boolean, default: false },
    wicketKind: { type: String, default: null },
    playerOut: { type: String, default: null },
    freeHit: { type: Boolean, default: false },

    inningsEnd: { type: Boolean, default: false },
    matchEnd: { type: Boolean, default: false },
    result: { type: String, default: null },

    score: scoreSchema, // scoreboard AFTER this delivery
    commentary: { type: String, default: '' },
    commentarySource: { type: String, enum: ['template', 'ai'], default: 'template' },

    // Engine state needed to continue after a server restart. Never sent to clients.
    engine: { type: Schema.Types.Mixed, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true }); // replay + duplicate protection
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 }); // "runs in over N" for settling predictions

module.exports = model('Ball', ballSchema);
