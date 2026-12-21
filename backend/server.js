'use strict';

require('dotenv').config();

const app = require('./app');
const { initSchema, pool } = require('./config/db');

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

async function start() {
  if (process.env.NODE_ENV === 'production'
    && (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change-me'))) {
    console.error('[server] Refusing to start in production without a strong JWT_SECRET.');
    process.exit(1);
  }
  try {
    await initSchema();
    console.log('[db] Schema ready (tables + default categories)');
  } catch (err) {
    console.error('[db] Failed to initialise schema. Is MySQL running and .env correct?');
    console.error(err.code || '', err.message || String(err));
    process.exit(1);
  }
  const server = app.listen(PORT, HOST, () => {
    console.log(`[server] Listening on http://${HOST}:${PORT} (${process.env.NODE_ENV || 'development'})`);
  });

  // Graceful shutdown (Docker / PaaS send SIGTERM on deploy or restart).
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${signal} received, shutting down…`);
    server.close(async () => {
      try { await pool.end(); } catch (err) { /* already closed */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  return server;
}

if (require.main === module) start();

module.exports = app;
