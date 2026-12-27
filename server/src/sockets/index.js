'use strict';
const { bus, EVENTS } = require('../utils/eventBus');
const { hub } = require('./hub');
const messages = require('./messages');
const registry = require('../services/engineRegistry');
const matchService = require('../services/matchService');
const { attachWebSocket } = require('./wsServer');
const { attachSocketIo } = require('./ioServer');

let listening = false;

/** Turn internal bus events into messages for connected fans. Call once at boot. */
function registerBusListeners() {
  if (listening) return;
  listening = true;
  bus.on(EVENTS.BALL, (matchId, ball) => hub.broadcast(matchId, messages.ball(ball)));
  bus.on(EVENTS.COMMENTARY, (matchId, payload) => hub.broadcast(matchId, messages.commentary(payload)));
  bus.on(EVENTS.CHAT, (matchId, message) => hub.broadcast(matchId, messages.chat(message)));
  bus.on(EVENTS.LEADERBOARD, (matchId, board) => hub.broadcast(matchId, messages.leaderboard(board)));
}

/** Attach /ws and /socket.io to the HTTP server. */
function attachRealtime(server) {
  const deps = {
    hub,
    fetchBalls: matchService.getBallsAfter,
    getLastSeq: async (matchId) => registry.get(matchId).lastSeq,
  };
  const ws = attachWebSocket(server, deps);
  const io = attachSocketIo(server, deps);
  return {
    close() {
      ws.close();
      io.close();
    },
  };
}

module.exports = { registerBusListeners, attachRealtime };
