import express from 'express';
import { env } from './config/env.js';
import { requireTrustedOrigin, securityHeaders } from './middleware/security.middleware.js';
import { sessionMiddleware } from './modules/auth/session.middleware.js';
import {
  limitLoginByIp,
  limitRegistrationByIp,
} from './modules/auth/auth-rate-limiter.js';
import pool from './database/pool.js';
import authRouter from './modules/auth/auth.routes.js';
import usersRouter from './modules/users/users.routes.js';
import restaurantsRouter from './modules/restaurants/restaurants.routes.js';

const app = express();

// Trust only explicitly configured proxy networks.
// An empty configuration disables all forwarded-header trust.
app.set(
  'trust proxy',
  env.trustedProxyCidrs.length > 0 ? env.trustedProxyCidrs : false,
);


// Remove the Express signature and apply security headers to every response.
app.disable('x-powered-by');
app.use(securityHeaders);

// Verify the source of every unsafe versioned API request before
// rate limiting, body parsing, session access, or route handling.
app.use('/api/v1', requireTrustedOrigin);

// Apply authentication IP limits before body parsing and session access.
// These route-specific checks use req.ip and shared PostgreSQL state.
app.post('/api/v1/auth/register', limitRegistrationByIp);
app.post('/api/v1/auth/login', limitLoginByIp);

// Limit JSON request bodies to 16 KiB.
app.use(express.json({ limit: '16kb' }));

// Persistent server-side authentication sessions.
app.use(sessionMiddleware);

// Authentication API.
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/restaurants', restaurantsRouter);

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

// Centralized error handler. Keep this after all routes.
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'The request body exceeds the allowed size.',
      },
    });
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body contains invalid JSON.',
      },
    });
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });
});

export default app;
