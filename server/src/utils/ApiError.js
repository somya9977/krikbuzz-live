'use strict';

/**
 * An error we THROW ON PURPOSE for a known failure (bad input, not logged in, ...).
 * The central error handler turns it into: { error: { code, message, details } }
 */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(code, message, details) { return new ApiError(400, code, message, details); }
  static unauthorized(message = 'Authentication required') { return new ApiError(401, 'UNAUTHORIZED', message); }
  static forbidden(message = 'You do not have permission to do this') { return new ApiError(403, 'FORBIDDEN', message); }
  static notFound(code, message) { return new ApiError(404, code, message); }
  static conflict(code, message) { return new ApiError(409, code, message); }
  static unprocessable(code, message) { return new ApiError(422, code, message); }
  static tooMany(message, details) { return new ApiError(429, 'RATE_LIMITED', message, details); }
}

module.exports = ApiError;
