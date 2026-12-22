import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';

import pool from '../../database/pool.js';
import { env } from '../../config/env.js';

const PgSession = connectPgSimple(session);

const sessionStore = new PgSession({
  pool,
  schemaName: 'public',
  tableName: 'user_sessions',

  // Migrations, not the application process, own table creation.
  createTableIfMissing: false,

  // Session pruning is disabled in the automated test environment.
  pruneSessionInterval: env.nodeEnv === 'test'
    ? false
    : 15 * 60,
});

export const sessionMiddleware = session({
  name: env.session.cookieName,
  secret: env.session.secret,
  store: sessionStore,

  // Avoid unnecessary writes and uninitialized anonymous sessions.
  resave: false,
  saveUninitialized: false,

  // Refresh the idle timeout during active use.
  rolling: true,

  cookie: {
    httpOnly: true,
    secure: env.session.secureCookies,
    sameSite: 'lax',
    path: '/',
    maxAge: env.session.idleTimeoutMs,
  },
});
