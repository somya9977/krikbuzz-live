'use strict';
const logger = require('../utils/logger');

/**
 * The hub knows which connected fans (sessions) are watching which match,
 * and hands every broadcast event to each of them. It does no thinking: ordering,
 * replay and de-duplication are the session's job (see fanSession.js).
 */
class Hub {
  constructor() {
    this.rooms = new Map(); // matchId -> Set<FanSession>
  }

  join(matchId, session) {
    if (!this.rooms.has(matchId)) this.rooms.set(matchId, new Set());
    this.rooms.get(matchId).add(session);
  }

  leave(matchId, session) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    room.delete(session);
    if (room.size === 0) this.rooms.delete(matchId);
  }

  broadcast(matchId, event) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    for (const session of room) {
      try {
        session.handle(event);
      } catch (err) {
        logger.error('session failed to handle event', err);
      }
    }
  }

  size(matchId) {
    if (matchId) return this.rooms.get(matchId)?.size ?? 0;
    let n = 0;
    for (const room of this.rooms.values()) n += room.size;
    return n;
  }
}

module.exports = { Hub, hub: new Hub() };
