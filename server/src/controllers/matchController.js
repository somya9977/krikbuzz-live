'use strict';
const asyncHandler = require('../utils/asyncHandler');
const matchService = require('../services/matchService');
const simulateService = require('../services/simulateService');

// GET /api/matches -> 200 [ match, ... ]
exports.list = asyncHandler(async (req, res) => {
  res.json(await matchService.listMatches());
});

// GET /api/matches/:id -> 200 match
exports.get = asyncHandler(async (req, res) => {
  res.json(await matchService.getMatch(req.matchId));
});

// GET /api/matches/:id/balls?since=<seq>&limit=<n> -> 200 { balls: [ ... ] }  (oldest first, seq > since)
// Paging info travels in headers.
exports.balls = asyncHandler(async (req, res) => {
  const { since, limit } = req.valid.query;
  const engine = matchService.requireEngine(req.matchId);
  const balls = await matchService.getBallsAfter(req.matchId, since, limit);
  res.set('X-Last-Seq', String(engine.lastSeq));
  res.set('X-Has-More', String(balls.length === limit));
  res.set('Access-Control-Expose-Headers', 'X-Last-Seq, X-Has-More');
  res.json({ balls });
});

// POST /api/matches/:id/simulate  (admin) -> 201 { matchId, generated, balls, score, lastSeq }
exports.simulate = asyncHandler(async (req, res) => {
  res.status(201).json(await simulateService.simulate(req.matchId, req.valid.body));
});