'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { User } = require('../models');

function readToken(req) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  return scheme && scheme.toLowerCase() === 'bearer' && token ? token : null;
}

async function loadUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch (_) {
    throw ApiError.unauthorized('Invalid or expired token');
  }
  // Re-read the user so a deleted account (or a changed role) takes effect immediately.
  const user = await User.findById(payload.sub).select('name email role').lean();
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  return { id: String(user._id), name: user.name, email: user.email, role: user.role };
}

/** 401 unless a valid Bearer token is sent. Puts { id, name, email, role } on req.user. */
async function authenticate(req, res, next) {
  try {
    const token = readToken(req);
    if (!token) throw ApiError.unauthorized();
    req.user = await loadUser(token);
    next();
  } catch (err) {
    next(err);
  }
}

/** Like authenticate, but anonymous requests are allowed (req.user stays undefined). */
async function optionalAuth(req, res, next) {
  try {
    const token = readToken(req);
    if (token) req.user = await loadUser(token);
    next();
  } catch (err) {
    next(err);
  }
}

/** 403 unless the logged-in user has one of the roles. ALWAYS runs on the server, never trusting the client. */
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!roles.includes(req.user.role)) return next(ApiError.forbidden(`Requires role: ${roles.join(' or ')}`));
  return next();
};

module.exports = { authenticate, optionalAuth, authorize };
