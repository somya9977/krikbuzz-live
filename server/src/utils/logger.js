'use strict';
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = process.env.NODE_ENV === 'test' ? LEVELS.error : LEVELS[process.env.LOG_LEVEL] || LEVELS.info;

function write(level, args) {
  if (LEVELS[level] < threshold) return;
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  out(`${new Date().toISOString()} [${level.toUpperCase()}]`, ...args);
}

module.exports = {
  debug: (...a) => write('debug', a),
  info: (...a) => write('info', a),
  warn: (...a) => write('warn', a),
  error: (...a) => write('error', a),
};
