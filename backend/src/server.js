import app from './app.js';
import { env } from './config/env.js';
import pool from './database/pool.js';
import { logger } from './logging/logger.js';

const server = app.listen(env.port, () => {
  logger.info(
    { event: 'http.server.listening', port: env.port },
    'Resto Pro backend listening.',
  );
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;

  shuttingDown = true;
  logger.info(
    { event: 'server.shutdown.started', signal },
    'Graceful shutdown started.',
  );

  server.close(async (error) => {
    if (error) {
      logger.error(
        { event: 'http.server.shutdown_failed' },
        'HTTP server shutdown failed.',
      );
      process.exitCode = 1;
    }

    try {
      await pool.end();
      logger.info(
        { event: 'database.pool.closed' },
        'Database connection pool closed.',
      );
    } catch {
      logger.error(
        { event: 'database.pool.shutdown_failed' },
        'Database connection pool shutdown failed.',
      );
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
