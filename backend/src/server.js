import app from './app.js';
import { env } from './config/env.js';
import pool from './database/pool.js';

const server = app.listen(env.port, () => {
  console.log(`Resto Pro backend listening on port ${env.port}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;

  shuttingDown = true;
  console.log(`${signal} received. Shutting down gracefully...`);

  server.close(async (error) => {
    if (error) {
      console.error('HTTP server shutdown failed.');
      process.exitCode = 1;
    }

    try {
      await pool.end();
      console.log('Database connection pool closed.');
    } catch {
      console.error('Database connection pool shutdown failed.');
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
