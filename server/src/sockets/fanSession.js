'use strict';
/**
 * One FanSession = one connected fan (either a /ws connection or a Socket.IO connection).
 * It guarantees what milestone M3 asks for:
 *
 *   "A reconnecting fan receives every missed ball, IN ORDER, BEFORE live updates, with no
 *    duplicates and no holes."
 *
 * The trick is the order of operations:
 *   1. SUBSCRIBE to live events first. While we are still reading the database those live
 *      events are parked in `buffer` instead of being sent.
 *   2. REPLAY from the database every ball with seq > since, in pages.
 *   3. DRAIN the buffer: send each parked event, skipping any ball we already sent (seq <= lastSent).
 *   4. Only when the buffer is empty do we flip to LIVE mode, where events go straight out.
 *
 * Because we subscribed before reading, a ball can never fall between "replay" and "live".
 * `lastSent` is the safety net against duplicates; if a gap ever shows up we fill it from the DB.
 */
const logger = require('../utils/logger');
const messages = require('./messages');

class FanSession {
  /**
   * @param matchId, since   since = null means "live only" (no replay)
   * @param transport        { send(obj), close(code, reason) }
   * @param hub              Hub instance
   * @param fetchBalls       async (matchId, afterSeq, limit) => ball[] ordered by seq asc
   * @param getLastSeq       async (matchId) => newest seq we have
   */
  constructor({ matchId, since, transport, hub, fetchBalls, getLastSeq, batchSize = 500, maxBuffer = 5000 }) {
    this.matchId = matchId;
    this.since = since;
    this.transport = transport;
    this.hub = hub;
    this.fetchBalls = fetchBalls;
    this.getLastSeq = getLastSeq;
    this.batchSize = batchSize;
    this.maxBuffer = maxBuffer;

    this.lastSent = since ?? 0; // newest ball seq this fan has been given
    this.syncing = true; // true = park live events in `buffer`
    this.buffer = [];
    this.closed = false;
  }

  async start() {
    this.hub.join(this.matchId, this); // (1) subscribe BEFORE touching the database
    try {
      const newest = await this.getLastSeq(this.matchId);
      let announce = this.since !== null;
      if (this.since === null) {
        this.lastSent = newest; // live only: start from "now"
      } else if (this.since > newest) {
        // The fan claims to have seen balls we do not have (e.g. data was reset). Start fresh from now.
        this.lastSent = newest;
        this._send(messages.syncReset(newest));
        announce = false;
      }
      await this._catchUp({ announce });
    } catch (err) {
      logger.error(`[fan ${this.matchId}] initial sync failed`, err);
      this.close(1011, 'sync failed');
    }
  }

  /** Called by the hub for every broadcast event. */
  handle(event) {
    if (this.closed) return;
    if (this.syncing) {
      if (this.buffer.length >= this.maxBuffer) return this.close(1013, 'client too slow');
      this.buffer.push(event);
      return;
    }
    if (event.type === 'ball') {
      if (event.seq <= this.lastSent) return; // duplicate, already delivered
      if (event.seq > this.lastSent + 1) {
        // We missed something. Park this event and refill the hole from the database.
        this.buffer.push(event);
        this._catchUp({ announce: false }).catch((err) => this._fail(err));
        return;
      }
      this.lastSent = event.seq;
    }
    this._send(event);
  }

  async _catchUp({ announce }) {
    this.syncing = true; // set synchronously, before the first await, so no event slips past
    await this._fetchUntil(Infinity); // (2) replay from the database

    // (3) drain whatever arrived while we were busy
    while (this.buffer.length > 0 && !this.closed) {
      const event = this.buffer.shift();
      if (event.type === 'ball') {
        if (event.seq <= this.lastSent) continue;
        if (event.seq > this.lastSent + 1) {
          await this._fetchUntil(event.seq - 1);
          if (event.seq <= this.lastSent) continue;
          if (event.seq > this.lastSent + 1) logger.warn(`[fan ${this.matchId}] gap before seq ${event.seq}`);
        }
        this.lastSent = event.seq;
      }
      this._send(event);
    }

    // (4) the buffer is empty and we have not awaited since checking: safe to go live
    this.syncing = false;
    if (announce) this._send(messages.syncComplete(this.lastSent, this.since));
  }

  async _fetchUntil(untilSeq) {
    for (;;) {
      const balls = await this.fetchBalls(this.matchId, this.lastSent, this.batchSize);
      for (const ball of balls) {
        if (this.closed) return;
        if (ball.seq <= this.lastSent) continue;
        this.lastSent = ball.seq;
        this._send(messages.ball(ball));
      }
      if (balls.length < this.batchSize || this.lastSent >= untilSeq) return;
    }
  }

  _send(event) {
    if (this.closed) return;
    try {
      this.transport.send(event);
    } catch (err) {
      logger.warn(`[fan ${this.matchId}] send failed`, err.message);
    }
  }

  _fail(err) {
    logger.error(`[fan ${this.matchId}] resync failed`, err);
    this.close(1011, 'sync failed');
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.buffer = [];
    this.hub.leave(this.matchId, this);
  }

  close(code, reason) {
    this.dispose();
    try {
      this.transport.close(code, reason);
    } catch (_) {
      /* already closed */
    }
  }
}

module.exports = FanSession;
