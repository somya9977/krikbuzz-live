'use strict';
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { SlidingWindowLimiter } = require('../utils/rateLimiter');

/** Express middleware factory. Replies 429 + Retry-After when the key goes over the limit. */
function rateLimit({ max, windowMs, keyFn, message }) {
  const limiter = new SlidingWindowLimiter({ max, windowMs });
  const middleware = (req, res, next) => {
    const result = limiter.hit(keyFn(req));
    if (result.allowed) return next();
    const seconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
    res.set('Retry-After', String(seconds));
    return next(ApiError.tooMany(message || `Too many requests. Try again in ${seconds}s.`, { retryAfterSeconds: seconds }));
  };
  middleware.limiter = limiter;
  return middleware;
}

// 5 chat messages per user per 10 seconds (milestone M5). Counts every attempt, even rejected ones.
const chatLimiter = rateLimit({
  max: env.chat.maxMessages,
  windowMs: env.chat.windowMs,
  keyFn: (req) => `chat:${req.user.id}`,
  message: `You can send at most ${env.chat.maxMessages} messages every ${env.chat.windowMs / 1000} seconds.`,
});

// Protects the Gemini quota. Per user if logged in, otherwise per IP.
const askLimiter = rateLimit({
  max: env.ask.maxPerMinute,
  windowMs: 60_000,
  keyFn: (req) => (req.user ? `ask:${req.user.id}` : `ask-ip:${req.ip}`),
  message: 'You are asking too fast. Please wait a moment.',
});

// Generous on purpose: the evaluator may create many accounts from one IP.
const authLimiter = rateLimit({
  max: env.auth.maxPerWindow,
  windowMs: env.auth.windowMs,
  keyFn: (req) => `auth:${req.ip}`,
});

module.exports = { rateLimit, chatLimiter, askLimiter, authLimiter };
