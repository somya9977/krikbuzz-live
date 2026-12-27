'use strict';
const { Prediction, User } = require('../models');

/**
 * Standings = sum of prediction points per user for this match.
 * Everyone who has made at least one prediction is listed (so a new player appears with 0 points right away).
 * Ties share a rank (1, 2, 2, 4 ...). Tie-break order: points, then number of exact hits.
 */
async function getLeaderboard(matchId, { limit = 50, cycle } = {}) {
  const filter = { matchId };
  if (cycle) filter.cycle = cycle;

  const rows = await Prediction.aggregate([
    { $match: filter },
    {
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        predictions: { $sum: 1 },
        settled: { $sum: { $cond: [{ $eq: ['$status', 'settled'] }, 1, 0] } },
        correct: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'settled'] }, { $eq: ['$points', 10] }] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, correct: -1, _id: 1 } },
    { $limit: limit },
  ]);

  const users = await User.find({ _id: { $in: rows.map((r) => r._id) } })
    .select('name')
    .lean();
  const nameById = new Map(users.map((u) => [String(u._id), u.name]));

  let rank = 0;
  let prev = null;
  return rows.map((r, index) => {
    if (!prev || prev.points !== r.points || prev.correct !== r.correct) rank = index + 1;
    prev = r;
    return {
      rank,
      userId: String(r._id),
      name: nameById.get(String(r._id)) || 'Unknown',
      points: r.points,
      predictions: r.predictions,
      settled: r.settled,
      correct: r.correct,
    };
  });
}

module.exports = { getLeaderboard };
