'use strict';
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../utils/logger');
const ApiError = require('../utils/ApiError');
const { User } = require('../models');
const { publicUser } = require('../utils/serializers');

const BCRYPT_ROUNDS = 10;
// Used when the email does not exist, so "unknown email" and "wrong password" take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

function signToken(user) {
  return jwt.sign({ role: user.role, name: user.name }, env.jwtSecret, {
    subject: String(user._id),
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

async function signup({ name, email, password, role }) {
  if (await User.exists({ email })) throw ApiError.conflict('EMAIL_TAKEN', 'An account with this email already exists');

  // SECURITY: a visitor can never make themselves admin, unless the owner explicitly enabled it.
  const finalRole = role === 'admin' && env.allowAdminSignup ? 'admin' : 'fan';
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  try {
    user = await User.create({ name, email, passwordHash, role: finalRole });
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict('EMAIL_TAKEN', 'An account with this email already exists');
    throw err;
  }
  return { token: signToken(user), user: publicUser(user) };
}

async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  return { token: signToken(user), user: publicUser(user) };
}

async function getProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  return publicUser(user);
}

/** Create the admin account from ADMIN_EMAIL / ADMIN_PASSWORD on boot (never overwrites an existing password). */
async function seedAdmin() {
  const { email, password, name } = env.admin;
  if (!email || !password) return;
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      await existing.save();
    }
    return;
  }
  await User.create({ name, email, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS), role: 'admin' });
  logger.info(`[auth] admin account created for ${email}`);
}

module.exports = { signup, login, getProfile, seedAdmin };
