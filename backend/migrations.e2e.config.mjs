import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const migrationEnvPath = fileURLToPath(
  new URL('./.env.e2e.migrate', import.meta.url),
);

if (!fs.existsSync(migrationEnvPath)) {
  throw new Error('E2E migration environment file is missing.');
}

function parseEnvironment(source) {
  const result = {};

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');

    if (separator < 1) {
      throw new Error('E2E migration environment contains an invalid entry.');
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) {
      throw new Error('E2E migration environment contains an invalid key.');
    }

    if (Object.hasOwn(result, key)) {
      throw new Error(`Duplicate E2E migration environment key: ${key}`);
    }

    result[key] = value;
  }

  return result;
}

const environment = parseEnvironment(
  fs.readFileSync(migrationEnvPath, 'utf8'),
);

const requiredVariables = [
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_MIGRATOR_USER',
  'DB_MIGRATOR_PASSWORD',
];

for (const name of requiredVariables) {
  if (!environment[name] || !environment[name].trim()) {
    throw new Error(`Missing E2E migration variable: ${name}`);
  }
}

const expectedConfiguration = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '5433',
  DB_NAME: 'resto_projo_e2e',
  DB_MIGRATOR_USER: 'resto_projo_e2e_migrator',
};

for (const [name, expected] of Object.entries(expectedConfiguration)) {
  if (environment[name] !== expected) {
    throw new Error(`Unexpected E2E migration setting: ${name}`);
  }
}

const port = Number(environment.DB_PORT);

if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
  throw new Error('E2E migration DB_PORT must be a valid TCP port.');
}

export default {
  'database-url-var': {
    host: environment.DB_HOST,
    port,
    database: environment.DB_NAME,
    user: environment.DB_MIGRATOR_USER,
    password: environment.DB_MIGRATOR_PASSWORD,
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
