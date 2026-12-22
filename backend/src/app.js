import express from 'express';
import pool from './database/pool.js';

const app = express();

// Parse incoming JSON request bodies.
app.use(express.json());

// Liveness: confirms the HTTP application is running.
app.get('/health/live', (req, res) => {
  res.status(200).json({
    data: {
      status: 'ok',
    },
  });
});

// Readiness: confirms the application can access PostgreSQL.
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');

    res.status(200).json({
      data: {
        status: 'ok',
        database: 'connected',
      },
    });
  } catch (error) {
    console.error(
      'Database health check failed:',
      error.code ?? 'UNKNOWN',
    );

    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is unavailable.',
      },
    });
  }
});

export default app;
