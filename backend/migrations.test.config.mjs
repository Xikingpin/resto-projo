import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const migrationEnvPath = fileURLToPath(
  new URL('./.env.migrate', import.meta.url),
);

if (!existsSync(migrationEnvPath)) {
  throw new Error('The migration environment file is missing.');
}

process.loadEnvFile(migrationEnvPath);

function requiredString(name) {
  const value = process.env[name];

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required migration variable: ${name}`);
  }

  return value;
}

const host = requiredString('DB_HOST');
const port = Number(requiredString('DB_PORT'));
const user = requiredString('DB_MIGRATOR_USER');
const password = requiredString('DB_MIGRATOR_PASSWORD');

// This configuration is exclusively for the isolated local test database.
// Never read DB_NAME from .env.migrate: that file normally targets development.
const expectedConfiguration = {
  DB_HOST: '127.0.0.1',
  DB_PORT: 5433,
  DB_MIGRATOR_USER: 'resto_projo_migrator',
};

if (host !== expectedConfiguration.DB_HOST) {
  throw new Error('Test migrations require DB_HOST=127.0.0.1.');
}

if (!Number.isSafeInteger(port) || port !== expectedConfiguration.DB_PORT) {
  throw new Error('Test migrations require DB_PORT=5433.');
}

if (user !== expectedConfiguration.DB_MIGRATOR_USER) {
  throw new Error('Test migrations require the dedicated migrator role.');
}

export default {
  'database-url-var': {
    host,
    port,
    database: 'resto_projo_test',
    user,
    password,
  },

  schema: 'public',

  'migrations-schema': 'migrations',
  'create-migrations-schema': true,
  'migrations-table': 'pgmigrations',

  'migrations-dir': 'migrations',
  'migration-file-language': 'js',

  'check-order': true,
  'single-transaction': true,
};
