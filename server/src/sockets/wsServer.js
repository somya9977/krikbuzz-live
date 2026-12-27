'use strict';
/**
 * Plain WebSocket endpoint:  ws(s)://host/ws?matchId=demo&since=123
 * Built on the `ws` library so ANY standard WebSocket client (browser, wscat, the evaluator) can connect.
 */
const { WebSocketServer } = require('ws');
const logger = require('../utils/logger');
const messages = require('./messages');
const FanSession = require('./fanSession');
const { parseConnectParams } = require('./connect');

const MAX_CLIENTS = 1000;
const HEARTBEAT_MS = 25_000;

function attachWebSocket(server, { hub, fetchBalls, getLastSeq }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  // We only take over upgrade requests for /ws. Socket.IO handles /socket.io on the same server.
  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (_) {
      return socket.destroy();
    }
    if (url.pathname === '/ws') {
      return wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, url));
    }
    if (!url.pathname.startsWith('/socket.io')) socket.destroy();
    return undefined;
  });

  function onConnection(ws, url) {
    const params = parseConnectParams({
      matchId: url.searchParams.get('matchId'),
      since: url.searchParams.get('since'),
    });
    if (!params.ok) {
      ws.send(JSON.stringify(messages.error(params.code, params.message)));
      return ws.close(1008, params.code);
    }
    if (hub.size() >= MAX_CLIENTS) {
      ws.send(JSON.stringify(messages.error('SERVER_BUSY', 'Too many connections')));
      return ws.close(1013, 'busy');
    }

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const transport = {
      send(event) {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > 1_000_000) return ws.terminate(); // fan is not reading; drop them
        ws.send(JSON.stringify(event));
        return undefined;
      },
      close: (code, reason) => ws.close(code, reason),
    };
    const session = new FanSession({ ...params, transport, hub, fetchBalls, getLastSeq });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg && msg.type === 'ping') transport.send(messages.pong());
      } catch (_) {
        /* ignore garbage */
      }
    });
    ws.on('close', () => session.dispose());
    ws.on('error', (err) => {
      logger.debug('ws error', err.message);
      session.dispose();
    });

    session.start();
    return undefined;
  }

  // Detect dead connections (phone went into a tunnel...) so rooms do not fill with ghosts.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
      } else {
        ws.isAlive = false;
        ws.ping();
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}

module.exports = { attachWebSocket };
