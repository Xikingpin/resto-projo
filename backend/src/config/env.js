import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';

// Resolve .env relative to the backend package.
const envFilePath = fileURLToPath(
  new URL('../../.env', import.meta.url),
);

// Load application-only environment variables.
if (existsSync(envFilePath)) {
  process.loadEnvFile(envFilePath);
}

function requiredString(name) {
  const value = process.env[name];

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function integerVariable(name, defaultValue, minimum, maximum) {
  const rawValue = process.env[name] ?? String(defaultValue);
  const value = Number(rawValue);

  if (
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(
      `${name} must be an integer between ${minimum} and ${maximum}.`,
    );
  }

  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

if (!['development', 'test', 'production'].includes(nodeEnv)) {
  throw new Error(
    'NODE_ENV must be development, test, or production.',
  );
}

const LOG_LEVELS = Object.freeze([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
]);

function resolveLogLevel(rawValue, environment) {
  const defaults = {
    development: 'debug',
    test: 'silent',
    production: 'info',
  };

  const level = rawValue ?? defaults[environment];

  if (!LOG_LEVELS.includes(level)) {
    throw new Error(
      `LOG_LEVEL must be one of: ${LOG_LEVELS.join(', ')}.`,
    );
  }

  return level;
}

const logLevel = resolveLogLevel(
  process.env.LOG_LEVEL,
  nodeEnv,
);

function parseTrustedProxyCidrs(rawValue) {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return [];
  }

  const entries = rawValue.split(',').map((entry) => entry.trim());

  if (entries.some((entry) => entry === '')) {
    throw new Error('TRUSTED_PROXY_CIDRS contains an empty entry.');
  }

  if (new Set(entries).size !== entries.length) {
    throw new Error('TRUSTED_PROXY_CIDRS contains duplicate entries.');
  }

  for (const entry of entries) {
    const parts = entry.split('/');

    if (parts.length > 2) {
      throw new Error('TRUSTED_PROXY_CIDRS contains an invalid CIDR.');
    }

    const addressFamily = isIP(parts[0]);

    if (addressFamily === 0) {
      throw new Error('TRUSTED_PROXY_CIDRS must contain valid IP addresses or CIDRs.');
    }

    if (parts.length === 2) {
      const prefix = parts[1];
      const maximumPrefix = addressFamily === 4 ? 32 : 128;

      if (
        !/^\d+$/.test(prefix) ||
        !Number.isSafeInteger(Number(prefix)) ||
        Number(prefix) < 1 ||
        Number(prefix) > maximumPrefix
      ) {
        throw new Error('TRUSTED_PROXY_CIDRS contains an invalid or unsafe network prefix.');
      }
    }
  }

  return entries;
}
function parseAllowedOrigins(rawValue, environment) {
  const defaultValue = environment === 'development'
    ? 'http://localhost:5173,http://127.0.0.1:5173'
    : environment === 'test'
      ? 'http://127.0.0.1:5173'
      : null;

  const configuredValue = rawValue ?? defaultValue;

  if (typeof configuredValue !== 'string' || configuredValue.trim() === '') {
    throw new Error('APP_ALLOWED_ORIGINS must contain one or more trusted HTTP(S) origins.');
  }

  const entries = configuredValue.split(',').map((entry) => entry.trim());

  if (entries.some((entry) => entry === '')) {
    throw new Error('APP_ALLOWED_ORIGINS contains an empty entry.');
  }

  const origins = entries.map((entry) => {
    let parsed;

    try {
      parsed = new URL(entry);
    } catch {
      throw new Error('APP_ALLOWED_ORIGINS contains an invalid URL.');
    }

    if (
      !['http:', 'https:'].includes(parsed.protocol)
      || (environment === 'production' && parsed.protocol !== 'https:')
      || parsed.origin !== entry
      || parsed.username !== ''
      || parsed.password !== ''
    ) {
      throw new Error(
        'APP_ALLOWED_ORIGINS entries must be canonical HTTPS origins in production and canonical HTTP(S) origins elsewhere, without paths or credentials.',
      );
    }

    return parsed.origin;
  });

  if (new Set(origins).size !== origins.length) {
    throw new Error('APP_ALLOWED_ORIGINS contains duplicate origins.');
  }

  return origins;
}

const allowedOrigins = parseAllowedOrigins(
  process.env.APP_ALLOWED_ORIGINS,
  nodeEnv,
);

const sessionSecret = requiredString('SESSION_SECRET');

if (!/^[a-f0-9]{128}$/i.test(sessionSecret)) {
  throw new Error(
    'SESSION_SECRET must contain 64 random bytes encoded as 128 hexadecimal characters.',
  );
}

const sessionIdleTimeoutMs = integerVariable(
  'SESSION_IDLE_TIMEOUT_MS',
  1800000,
  60000,
  86400000,
);

const sessionAbsoluteTimeoutMs = integerVariable(
  'SESSION_ABSOLUTE_TIMEOUT_MS',
  28800000,
  300000,
  604800000,
);

if (sessionAbsoluteTimeoutMs < sessionIdleTimeoutMs) {
  throw new Error(
    'SESSION_ABSOLUTE_TIMEOUT_MS must not be shorter than SESSION_IDLE_TIMEOUT_MS.',
  );
}

export const env = Object.freeze({
  nodeEnv,
  logLevel,

  port: integerVariable('PORT', 5000, 1, 65535),

  database: Object.freeze({
    host: requiredString('DB_HOST'),
    port: integerVariable('DB_PORT', 5432, 1, 65535),
    name: requiredString('DB_NAME'),

    app: Object.freeze({
      user: requiredString('DB_APP_USER'),
      password: requiredString('DB_APP_PASSWORD'),
    }),

    pool: Object.freeze({
      max: integerVariable('DB_POOL_MAX', 10, 1, 100),
      idleTimeoutMillis: integerVariable(
        'DB_IDLE_TIMEOUT_MS',
        30000,
        1000,
        300000,
      ),
      connectionTimeoutMillis: integerVariable(
        'DB_CONNECTION_TIMEOUT_MS',
        5000,
        100,
        60000,
      ),
    }),
  }),

  trustedProxyCidrs: Object.freeze(
    parseTrustedProxyCidrs(process.env.TRUSTED_PROXY_CIDRS ?? ''),
  ),

  security: Object.freeze({
    allowedOrigins: Object.freeze(allowedOrigins),
  }),

  authRateLimits: Object.freeze({
    loginIp: Object.freeze({
      points: integerVariable('AUTH_LOGIN_IP_POINTS', 60, 1, 10000),
      durationSeconds: integerVariable(
        'AUTH_LOGIN_IP_DURATION_SECONDS',
        900,
        1,
        604800,
      ),
    }),

    registrationIp: Object.freeze({
      points: integerVariable('AUTH_REGISTER_IP_POINTS', 10, 1, 10000),
      durationSeconds: integerVariable(
        'AUTH_REGISTER_IP_DURATION_SECONDS',
        3600,
        1,
        604800,
      ),
    }),

    loginFailure: Object.freeze({
      points: integerVariable('AUTH_LOGIN_FAILURE_POINTS', 5, 1, 1000),
      durationSeconds: integerVariable(
        'AUTH_LOGIN_FAILURE_DURATION_SECONDS',
        900,
        1,
        604800,
      ),
    }),
  }),

  argon2: Object.freeze({
    maxConcurrentOperations: integerVariable(
      'ARGON2_MAX_CONCURRENT_OPERATIONS',
      2,
      1,
      16,
    ),
    maxQueuedOperations: integerVariable(
      'ARGON2_MAX_QUEUED_OPERATIONS',
      8,
      0,
      1000,
    ),
  }),
  session: Object.freeze({
    secret: sessionSecret,
    cookieName: nodeEnv === 'production'
      ? '__Host-resto.sid'
      : 'resto.sid',
    secureCookies: nodeEnv === 'production',
    idleTimeoutMs: sessionIdleTimeoutMs,
    absoluteTimeoutMs: sessionAbsoluteTimeoutMs,
  }),
});
