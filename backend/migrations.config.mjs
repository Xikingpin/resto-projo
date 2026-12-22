import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Resolve migration credentials independently of Express.
const migrationEnvPath = fileURLToPath(
  new URL('./.env.migrate', import.meta.url),
);

// Load only the migration environment file.
if (existsSync(migrationEnvPath)) {
  process.loadEnvFile(migrationEnvPath);
}

function requiredString(name) {
  const value = process.env[name];

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required migration variable: ${name}`);
  }

  return value;
}

const port = Number(requiredString('DB_PORT'));

if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
  throw new Error('DB_PORT must be a valid TCP port.');
}

export default {
  'database-url-var': {
    host: requiredString('DB_HOST'),
    port,
    database: requiredString('DB_NAME'),
    user: requiredString('DB_MIGRATOR_USER'),
    password: requiredString('DB_MIGRATOR_PASSWORD'),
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
