'use strict';
const asyncHandler = require('../utils/asyncHandler');
const predictionService = require('../services/predictionService');
const leaderboardService = require('../services/leaderboardService');
const { requireEngine } = require('../services/matchService');

// POST /api/matches/:id/predictions  { over?, bucket } -> 201 { prediction }
exports.create = asyncHandler(async (req, res) => {
  const prediction = await predictionService.createPrediction({
    userId: req.user.id,
    matchId: req.matchId,
    ...req.valid.body,
  });
  res.status(201).json({ prediction });
});

// GET /api/matches/:id/predictions/me -> 200 [ prediction, ... ]
exports.mine = asyncHandler(async (req, res) => {
  requireEngine(req.matchId);
  res.json(await predictionService.listMine(req.user.id, req.matchId));
});

// GET /api/matches/:id/leaderboard?limit=&cycle= -> 200 [ { rank, userId, name, points, ... } ]
exports.leaderboard = asyncHandler(async (req, res) => {
  requireEngine(req.matchId);
  res.json(await leaderboardService.getLeaderboard(req.matchId, req.valid.query));
});
