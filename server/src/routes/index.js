'use strict';
const { Router } = require('express');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth, authorize } = require('../middleware/auth');
const { chatLimiter, askLimiter, authLimiter } = require('../middleware/rateLimit');
const ApiError = require('../utils/ApiError');
const schemas = require('../validators/schemas');
const auth = require('../controllers/authController');
const matches = require('../controllers/matchController');
const predictions = require('../controllers/predictionController');
const chat = require('../controllers/chatController');
const ask = require('../controllers/askController');
const { health } = require('../controllers/healthController');

const api = Router();

api.get('/health', health);

// ---- auth ----
api.post('/auth/signup', authLimiter, validate(schemas.signup), auth.signup);
api.post('/auth/login', authLimiter, validate(schemas.login), auth.login);
api.get('/auth/me', authenticate, auth.me);

// ---- matches ----
const match = Router({ mergeParams: true });
match.param('id', (req, res, next, id) => {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return next(ApiError.notFound('MATCH_NOT_FOUND', 'Match not found'));
  req.matchId = id;
  return next();
});

api.get('/matches', matches.list);
api.use('/matches', match);

match.get('/:id', matches.get);
match.get('/:id/balls', validate(schemas.ballsQuery, 'query'), matches.balls);

match.post('/:id/predictions', authenticate, validate(schemas.prediction), predictions.create);
match.get('/:id/predictions/me', authenticate, predictions.mine);
match.get('/:id/leaderboard', validate(schemas.leaderboardQuery, 'query'), predictions.leaderboard);

match.get('/:id/chat', validate(schemas.chatHistoryQuery, 'query'), chat.history);
match.post('/:id/chat', authenticate, chatLimiter, validate(schemas.chat), chat.post);

match.post('/:id/ask', optionalAuth, askLimiter, validate(schemas.ask), ask.ask);

match.post('/:id/simulate', authenticate, authorize('admin'), validate(schemas.simulate), matches.simulate);

module.exports = api;
