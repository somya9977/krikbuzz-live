'use strict';
/**
 * Calls engine.bowl() on a fixed rhythm, forever. This is what makes the `demo` match "live".
 *
 * Why not setInterval? If one tick is slow (DB hiccup) setInterval can pile up several ticks and
 * fire them back to back. Here the next tick is only scheduled AFTER the current one ends, and the
 * wait is shortened by however long the tick took, so the rhythm stays steady.
 */
const logger = require('../utils/logger');

class SimulatorJob {
  constructor(engine, { intervalMs }) {
    this.engine = engine;
    this.intervalMs = intervalMs;
    this.running = false;
    this.timer = null;
    this.tick = this.tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.timer = setTimeout(this.tick, this.intervalMs);
    logger.info(`[simulator] "${this.engine.matchId}" started: 1 ball every ${this.intervalMs} ms`);
  }

  async tick() {
    if (!this.running) return;
    const startedAt = Date.now();
    try {
      await this.engine.bowl();
    } catch (err) {
      // A failed ball must never kill the loop. We just try again on the next tick.
      logger.error(`[simulator] ball failed for "${this.engine.matchId}":`, err.message);
    }
    if (!this.running) return;
    const wait = Math.max(0, this.intervalMs - (Date.now() - startedAt));
    this.timer = setTimeout(this.tick, wait);
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = SimulatorJob;
