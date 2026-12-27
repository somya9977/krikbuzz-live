'use strict';
// All configuration lives here. Nothing else in the app reads process.env directly,
// so there is exactly one place to look when something behaves differently on Render.
require('dotenv').config({ quiet: true });

const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};
const toBool = (value, fallback) =>
  value === undefined || value === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
const toList = (value, fallback) =>
  value ? String(value).split(',').map((s) => s.trim()).filter(Boolean) : fallback;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

if (isProd) {
  const missing = ['MONGODB_URI', 'JWT_SECRET'].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const env = {
  nodeEnv,
  isProd,
  port: toInt(process.env.PORT, 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins: toList(process.env.CORS_ORIGINS, ['*']),

  admin: {
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || '',
    name: process.env.ADMIN_NAME || 'Admin',
  },
  allowAdminSignup: toBool(process.env.ALLOW_ADMIN_SIGNUP, false),

  simulator: {
    enabled: toBool(process.env.SIMULATOR_ENABLED, true),
    // Challenge rule: at least one ball every 3 seconds. 2.5s leaves headroom for DB latency.
    ballIntervalMs: clamp(toInt(process.env.BALL_INTERVAL_MS, 2500), 200, 3000),
    demoOvers: clamp(toInt(process.env.DEMO_OVERS, 5), 1, 20),
    retainCycles: Math.max(2, toInt(process.env.RETAIN_CYCLES, 40)),
  },

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
    timeoutMs: toInt(process.env.GEMINI_TIMEOUT_MS, 8000),
    moderationTimeoutMs: toInt(process.env.GEMINI_MODERATION_TIMEOUT_MS, 2500),
  },
  commentary: {
    batchSize: clamp(toInt(process.env.COMMENTARY_BATCH_SIZE, 4), 1, 12),
    flushMs: toInt(process.env.COMMENTARY_FLUSH_MS, 8000),
    maxQueue: 60,
  },

  chat: { maxMessages: 5, windowMs: 10_000, maxLength: 300 },
  ask: { maxPerMinute: 20, maxLength: 300 },
  auth: { maxPerWindow: 300, windowMs: 5 * 60_000 },
};

module.exports = env;
