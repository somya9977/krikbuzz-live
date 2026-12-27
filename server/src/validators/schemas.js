'use strict';
const { z } = require('zod');
const env = require('../config/env');
const { normalizeBucket } = require('../utils/cricket');
const { EXTRA_TYPES, WICKET_KINDS } = require('../services/scoringService');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Lets a client send a common alternative field name (e.g. "text" instead of "message"). */
const withAliases = (aliasMap) => (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const out = { ...value };
  for (const [target, aliases] of Object.entries(aliasMap)) {
    if (out[target] !== undefined) continue;
    const found = aliases.find((a) => out[a] !== undefined);
    if (found) out[target] = out[found];
  }
  return out;
};

const email = z.string().trim().toLowerCase().regex(EMAIL_RE, 'Enter a valid email address').max(120);

const signup = z.preprocess(
  withAliases({ name: ['username', 'fullName', 'displayName'] }),
  z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(40),
    email,
    password: z.string().min(6, 'Password must be at least 6 characters').max(72),
    role: z.enum(['fan', 'admin']).optional(), // honoured only if ALLOW_ADMIN_SIGNUP=true
  })
);

const login = z.object({
  email: z.string().trim().toLowerCase().min(1).max(120),
  password: z.string().min(1).max(72),
});

const prediction = z.preprocess(
  withAliases({
    bucket: ['predictedBucket', 'prediction', 'range', 'predictedRuns', 'runs'],
    over: ['overNumber', 'overNo'],
  }),
  z.object({
    innings: z.coerce.number().int().min(1).max(2).optional(),
    over: z.coerce.number().int().min(1).max(50).optional(), // default: the next over that has not started
    bucket: z
      .union([z.string(), z.number()])
      .transform((v) => normalizeBucket(v))
      .refine((v) => v !== null, { message: 'bucket must be "0-5", "6-10" or "11+"' }),
  })
);

const chat = z.preprocess(
  withAliases({ message: ['text', 'content', 'msg'] }),
  z.object({ message: z.string().trim().min(1, 'Message cannot be empty').max(env.chat.maxLength) })
);

const ask = z.preprocess(
  withAliases({ question: ['q', 'query', 'prompt', 'message'] }),
  z.object({ question: z.string().trim().min(2, 'Ask a question').max(env.ask.maxLength) })
);

const outcome = z.object({
  extraType: z.enum(EXTRA_TYPES).optional(),
  runsBat: z.number().int().min(0).max(7).optional(),
  extraRuns: z.number().int().min(0).max(7).optional(),
  wicket: z
    .object({ kind: z.enum(WICKET_KINDS), playerOut: z.enum(['striker', 'nonStriker']).optional() })
    .nullable()
    .optional(),
});

const simulate = z.preprocess(
  withAliases({ balls: ['count', 'n'] }),
  z.object({
    balls: z.coerce.number().int().min(1).max(60).optional(),
    outcome: outcome.optional(), // force one specific delivery (testing); only with balls = 1
  })
);

const ballsQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

const leaderboardQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cycle: z.coerce.number().int().min(1).optional(),
});

const chatHistoryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

module.exports = { signup, login, prediction, chat, ask, simulate, ballsQuery, leaderboardQuery, chatHistoryQuery };