'use strict';

/**
 * Sliding-window limiter: "at most `max` hits in any `windowMs` period, per key".
 * Example: 5 chat messages per user per 10 seconds => new SlidingWindowLimiter({ max: 5, windowMs: 10000 }).
 * It keeps the timestamps of recent hits in memory (fine for one server instance).
 */
class SlidingWindowLimiter {
  constructor({ max, windowMs }) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map(); // key -> [timestamps]
    this.sweeper = setInterval(() => this.sweep(), Math.max(windowMs, 30_000));
    this.sweeper.unref();
  }

  hit(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) || []).filter((t) => t > cutoff);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return { allowed: false, retryAfterMs: recent[0] + this.windowMs - now };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterMs: 0 };
  }

  sweep(now = Date.now()) {
    for (const [key, times] of this.hits) {
      const live = times.filter((t) => t > now - this.windowMs);
      if (live.length === 0) this.hits.delete(key);
      else this.hits.set(key, live);
    }
  }

  stop() {
    clearInterval(this.sweeper);
  }
}

module.exports = { SlidingWindowLimiter };
