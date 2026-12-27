'use strict';
/**
 * Socket.IO endpoint (same replay guarantees as /ws, same FanSession underneath).
 *
 *   const socket = io(API_URL, { query: { matchId: 'demo', since: lastSeq } });
 *   socket.on('ball', (ball) => ...)      // also: commentary, chat, leaderboard, sync_complete, sync_reset
 *   socket.on('stream_error', (e) => ...) // bad matchId / since
 */
const { Server } = require('socket.io');
const env = require('../config/env');
const FanSession = require('./fanSession');
const messages = require('./messages');
const { parseConnectParams } = require('./connect');

function attachSocketIo(server, { hub, fetchBalls, getLastSeq }) {
  const io = new Server(server, {
    path: '/socket.io',
    serveClient: false,
    destroyUpgrade: false, // let the raw /ws handler (wsServer.js) own its upgrades
    cors: { origin: env.corsOrigins.includes('*') ? '*' : env.corsOrigins },
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });

  io.on('connection', (socket) => {
    const auth = socket.handshake.auth || {};
    const query = socket.handshake.query || {};
    const params = parseConnectParams({ matchId: auth.matchId ?? query.matchId, since: auth.since ?? query.since });
    if (!params.ok) {
      socket.emit('stream_error', messages.error(params.code, params.message));
      return socket.disconnect(true);
    }

    const transport = {
      send: (event) => socket.emit(event.type === 'error' ? 'stream_error' : event.type, event),
      close: () => socket.disconnect(true),
    };
    const session = new FanSession({ ...params, transport, hub, fetchBalls, getLastSeq });
    socket.on('disconnect', () => session.dispose());
    session.start();
    return undefined;
  });

  return { close: () => io.close() };
}

module.exports = { attachSocketIo };
