'use strict';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render puts one proxy in front of us; needed for the real client IP

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? '*' : env.corsOrigins,
      exposedHeaders: ['X-Last-Seq', 'X-Has-More', 'Retry-After'],
    })
  );
  app.use(express.json({ limit: '10kb' }));

  app.get('/', (req, res) => res.json({ name: 'Krikbuzz Live API', health: '/api/health' }));
  app.use('/api', routes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
