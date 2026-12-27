'use strict';
const asyncHandler = require('../utils/asyncHandler');
const askService = require('../services/askService');

// POST /api/matches/:id/ask { question } -> 200 { answer, answerable, source, asOfSeq, ... }
exports.ask = asyncHandler(async (req, res) => {
  res.json(await askService.ask(req.matchId, req.valid.body.question));
});
