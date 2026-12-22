import { existsSync } from 'node:fs';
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

export const env = Object.freeze({
  nodeEnv,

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
});
