'use strict';
const http = require('node:http');
const mongoose = require('mongoose');
const env = require('./config/env');
const logger = require('./utils/logger');
const models = require('./models');
const { createApp } = require('./app');
const { Match } = models;
const demoMatch = require('./config/demoMatch');
const matchService = require('./services/matchService');
const authService = require('./services/authService');
const registry = require('./services/engineRegistry');
const { MatchEngine } = require('./services/matchEngine');
const predictionService = require('./services/predictionService');
const commentaryService = require('./services/commentaryService');
const SimulatorJob = require('./jobs/simulatorJob');
const { registerBusListeners, attachRealtime } = require('./sockets');

/**
 * Boot order matters:
 *   DB -> seed demo match + admin -> one engine per match (resumes from last ball)
 *   -> event listeners (sockets, predictions, AI) -> simulator -> HTTP + WebSocket server
 * Listeners are registered BEFORE the simulator starts, so the very first ball is never missed.
 */
async function start({ port = env.port, mongoUri = env.mongoUri } = {}) {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20 });
  await Promise.all(Object.values(models).map((m) => m.init())); // make sure unique indexes exist
  logger.info('[db] connected');

  await matchService.ensureDemoMatch();
  await authService.seedAdmin();

  registry.clear();
  for (const doc of await Match.find().lean()) {
    const fixtures = doc.matchId === demoMatch.matchId ? demoMatch.fixtures : undefined;
    registry.register(await new MatchEngine(doc, { fixtures }).init());
  }

  registerBusListeners();
  predictionService.init();
  commentaryService.init();

  const jobs = [];
  if (env.simulator.enabled) {
    const demo = registry.get('demo');
    if (demo) {
      const job = new SimulatorJob(demo, { intervalMs: env.simulator.ballIntervalMs });
      job.start();
      jobs.push(job);
    }
  }

  const server = http.createServer(createApp());
  const realtime = attachRealtime(server);
  await new Promise((resolve) => server.listen(port, resolve));
  logger.info(`[http] listening on port ${server.address().port} (REST /api, WebSocket /ws, Socket.IO /socket.io)`);

  async function close() {
    jobs.forEach((j) => j.stop());
    realtime.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
  return { server, close, port: server.address().port };
}

if (require.main === module) {
  start()
    .then((app) => {
      const shutdown = (signal) => {
        logger.info(`${signal} received, shutting down`);
        app.close().finally(() => process.exit(0));
      };
      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      logger.error('Failed to start', err);
      process.exit(1);
    });
}

module.exports = { start };