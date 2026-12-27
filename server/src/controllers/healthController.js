'use strict';
const mongoose = require('mongoose');
const registry = require('../services/engineRegistry');
const { hub } = require('../sockets/hub');

// GET /api/health -> 200. Always 200 while the process is up, so Render does not restart us over a DB blip.
exports.health = (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  const demo = registry.get('demo');
  res.json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
    liveFans: hub.size(),
    demo: demo ? { lastSeq: demo.lastSeq } : null,
  });
};
