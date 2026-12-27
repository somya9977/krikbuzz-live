'use strict';
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { ScoringError } = require('../services/scoringService');
const env = require('../config/env');

function notFound(req, res, next) {
  next(ApiError.notFound('NOT_FOUND', `Route ${req.method} ${req.originalUrl} does not exist`));
}

/**
 * The ONE place errors become HTTP responses. Every failure looks the same:
 *   { "error": { "code": "SOME_CODE", "message": "human readable", "details": ... } }
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong on our side';
  let details;

  if (err instanceof ApiError) {
    ({ status, code, message, details } = err);
  } else if (err && err.name === 'ZodError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The request is invalid';
    details = err.issues.map((i) => ({ field: i.path.join('.') || '(body)', message: i.message }));
  } else if (err instanceof ScoringError) {
    status = 400;
    code = 'INVALID_DELIVERY';
    message = err.message;
  } else if (err && err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON';
  } else if (err && err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  } else if (err && err.name === 'CastError') {
    status = 400;
    code = 'INVALID_ID';
    message = 'Invalid identifier';
  } else if (err && err.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'That record already exists';
  } else {
    logger.error(`Unhandled error on ${req.method} ${req.originalUrl}`, err);
    if (!env.isProd && err && err.message) message = err.message; // helpful while developing
  }

  return res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}

module.exports = { notFound, errorHandler };
