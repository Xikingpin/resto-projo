import pino from 'pino';

import { env } from '../config/env.js';

// Redaction is a secondary safeguard. Application code must still avoid
// logging raw request, response, session, credential and database objects.
const SENSITIVE_PATHS = Object.freeze([
  // Passwords and password hashes.
  'password',
  'passwordHash',
  'password_hash',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'credentials.password',
  'credentials.passwordHash',
  'credentials.password_hash',
  'user.password',
  'user.passwordHash',
  'user.password_hash',

  // Protect password fields inside bounded metadata nesting.
  '*.password',
  '*.passwordHash',
  '*.password_hash',
  '*.*.password',
  '*.*.passwordHash',
  '*.*.password_hash',

  // Authentication headers and cookies.
  'authorization',
  'Authorization',
  'headers.authorization',
  'headers.Authorization',
  // Cover common one-level req/request wrappers as a secondary safeguard.
  '*.headers.authorization',
  '*.headers.Authorization',
  '*.headers.cookie',
  '*.headers.Cookie',
  '*.headers["set-cookie"]',
  '*.headers["Set-Cookie"]',
  '*.headers["x-csrf-token"]',
  '*.headers["X-CSRF-Token"]',
  'headers.cookie',
  'headers.Cookie',
  'headers["set-cookie"]',
  'headers["Set-Cookie"]',
  'headers["x-csrf-token"]',
  'headers["X-CSRF-Token"]',
  'cookie',
  'cookies',

  // Session identifiers and CSRF credentials.
  'sessionId',
  'sessionID',
  'session_id',
  'session.id',
  'session.cookie',
  '*.session.id',
  '*.session.cookie',
  '*.cookies',
  'csrfToken',
  'csrf_token',

  // Bearer tokens, API keys and secrets.
  'token',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'apiKey',
  'api_key',
  'secret',
  'sessionSecret',

  // Database connection credentials.
  'connectionString',
  'connection_string',
  'databaseUrl',
  'database_url',
  'database.password',
  'database.connectionString',
  'database.connection_string',

  // Defensive protection against accidental raw error objects.
  'err.message',
  'error.message',
]);

const PINO_OPTIONS = Object.freeze({
  base: {
    service: 'resto-projo',
  },

  // Use Pino's built-in numeric timestamp. No custom formatter is required.
  redact: {
    paths: SENSITIVE_PATHS,
    censor: '[REDACTED]',
  },
});

export function createLogger({
  level = env.logLevel,
  destination = process.stdout,
} = {}) {
  return pino(
    {
      ...PINO_OPTIONS,
      level,
    },
    destination,
  );
}

// One application-wide logger. Import this instance rather than creating
// separate loggers in individual routes, repositories or services.
export const logger = createLogger();
