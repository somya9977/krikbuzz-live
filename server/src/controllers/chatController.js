'use strict';
const asyncHandler = require('../utils/asyncHandler');
const chatService = require('../services/chatService');

// POST /api/matches/:id/chat { message } -> 201 { message } | 422 if abusive | 429 if too fast
exports.post = asyncHandler(async (req, res) => {
  const message = await chatService.postMessage({
    user: req.user,
    matchId: req.matchId,
    text: req.valid.body.message,
  });
  res.status(201).json({ message });
});

// GET /api/matches/:id/chat?limit= -> 200 [ message, ... ] oldest first
exports.history = asyncHandler(async (req, res) => {
  res.json(await chatService.recent(req.matchId, req.valid.query.limit));
});
