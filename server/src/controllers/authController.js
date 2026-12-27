'use strict';
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');

// POST /api/auth/signup -> 201 { token, user }
exports.signup = asyncHandler(async (req, res) => {
  res.status(201).json(await authService.signup(req.valid.body));
});

// POST /api/auth/login -> 200 { token, user }
exports.login = asyncHandler(async (req, res) => {
  res.json(await authService.login(req.valid.body));
});

// GET /api/auth/me -> 200 { user }
exports.me = asyncHandler(async (req, res) => {
  res.json({ user: await authService.getProfile(req.user.id) });
});
