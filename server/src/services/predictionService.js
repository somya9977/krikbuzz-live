'use strict';
/**
 * Over-runs predictions.
 *
 * Lifecycle of one prediction:   pending  -->  settled (points 10 / 3 / 0)
 *                                         \->  void    (innings ended before that over was completed)
 *
 * LOCK RULE: an over is locked the moment its first delivery is bowled. We only accept predictions
 * for overs that have not started. The check is made before AND after the insert (see createPrediction).
 */
const { Prediction, Ball } = require('../models');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { bus, EVENTS } = require('../utils/eventBus');
const { BUCKETS, bucketForRuns, predictionPoints } = require('../utils/cricket');
const { publicPrediction } = require('../utils/serializers');
const { requireEngine } = require('./matchService');
const { getLeaderboard } = require('./leaderboardService');

function locked() {
  return ApiError.conflict('PREDICTION_LOCKED', 'That over has already started, predictions are locked');
}

async function createPrediction({ userId, matchId, innings, over, bucket }) {
  const engine = requireEngine(matchId);
  const win = engine.getWindow();
  if (innings !== undefined && innings !== win.innings) {
    throw ApiError.badRequest('INNINGS_MISMATCH', `Predictions are open for innings ${win.innings} only`);
  }
  const targetOver = over ?? win.firstOpenOver;

  if (targetOver > win.maxOvers) {
    throw ApiError.badRequest('OVER_OUT_OF_RANGE', `This innings only has ${win.maxOvers} overs`);
  }
  if (targetOver <= win.startedOvers) throw locked();

  let doc;
  try {
    doc = await Prediction.create({
      userId,
      matchId,
      cycle: win.cycle,
      innings: win.innings,
      over: targetOver,
      bucket,
    });
  } catch (err) {
    // The unique index (user, match, cycle, innings, over) is the real "one per over" guarantee.
    if (err.code === 11000) throw ApiError.conflict('ALREADY_PREDICTED', 'You already predicted this over');
    throw err;
  }

  // Re-check: the over may have started while we were writing. If so, the prediction is too late.
  const after = engine.getWindow();
  if (after.cycle !== win.cycle || after.innings !== win.innings || targetOver <= after.startedOvers) {
    await Prediction.deleteOne({ _id: doc._id });
    throw locked();
  }
  return publicPrediction(doc);
}

async function listMine(userId, matchId, limit = 50) {
  const docs = await Prediction.find({ userId, matchId }).sort({ createdAt: -1 }).limit(limit).lean();
  return docs.map(publicPrediction);
}

/** Over finished: count its runs, then award points to every pending prediction for it. */
async function settleOver({ matchId, cycle, innings, over }) {
  const [agg] = await Ball.aggregate([
    { $match: { matchId, cycle, innings, over } },
    { $group: { _id: null, runs: { $sum: '$runs' } } },
  ]);
  const actualRuns = agg ? agg.runs : 0;
  const actualBucket = bucketForRuns(actualRuns);

  const results = await Promise.all(
    BUCKETS.map((bucket) =>
      Prediction.updateMany(
        { matchId, cycle, innings, over, status: 'pending', bucket },
        { $set: { status: 'settled', points: predictionPoints(bucket, actualBucket), actualRuns, actualBucket } }
      )
    )
  );
  const settled = results.reduce((sum, r) => sum + r.modifiedCount, 0);
  return { actualRuns, actualBucket, settled };
}

/** Innings ended early (all out / target chased): overs that will never be completed are void. */
async function voidFromOver({ matchId, cycle, innings, fromOver }) {
  return Prediction.updateMany(
    { matchId, cycle, innings, over: { $gte: fromOver }, status: 'pending' },
    { $set: { status: 'void', points: 0 } }
  );
}

async function onBall(matchId, ball) {
  const overDone = ball.legal && ball.ballInOver === 6;
  let changed = false;

  if (overDone) {
    const r = await settleOver({ matchId, cycle: ball.cycle, innings: ball.innings, over: ball.over });
    changed = r.settled > 0;
  }
  if (ball.inningsEnd) {
    await voidFromOver({
      matchId,
      cycle: ball.cycle,
      innings: ball.innings,
      fromOver: overDone ? ball.over + 1 : ball.over,
    });
  }
  if (changed) bus.emit(EVENTS.LEADERBOARD, matchId, await getLeaderboard(matchId));
}

let started = false;
/** Settle predictions automatically whenever the engine announces a ball. */
function init() {
  if (started) return;
  started = true;
  bus.on(EVENTS.BALL, (matchId, ball) => {
    onBall(matchId, ball).catch((err) => logger.error(`[predictions] settling failed at seq ${ball.seq}`, err));
  });
}

module.exports = { createPrediction, listMine, settleOver, voidFromOver, init };