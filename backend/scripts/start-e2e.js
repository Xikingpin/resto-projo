import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createE2EDatabasePool,
  resetE2EAuthRateLimits,
} from './e2e-test-database.js';

const environmentPath = fileURLToPath(
  new URL('../.env.e2e', import.meta.url),
);

if (!fs.existsSync(environmentPath)) {
  throw new Error('E2E application environment file is missing.');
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
      throw new Error('E2E environment contains an invalid entry.');
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) {
      throw new Error('E2E environment contains an invalid key.');
    }

    if (Object.hasOwn(result, key)) {
      throw new Error(`Duplicate E2E environment key: ${key}`);
    }

    result[key] = value;
  }

  return result;
}

const environment = parseEnvironment(
  fs.readFileSync(environmentPath, 'utf8'),
);

const expectedConfiguration = {
  NODE_ENV: 'test',
  APP_ALLOWED_ORIGINS: 'http://127.0.0.1:5174',
  PORT: '5001',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5433',
  DB_NAME: 'resto_projo_e2e',
  DB_APP_USER: 'resto_projo_e2e_app',
};

const requiredVariables = [
  ...Object.keys(expectedConfiguration),
  'DB_APP_PASSWORD',
  'SESSION_SECRET',
];

for (const name of requiredVariables) {
  if (!environment[name] || !environment[name].trim()) {
    throw new Error(`Missing E2E environment variable: ${name}`);
  }
}

for (const [name, expected] of Object.entries(expectedConfiguration)) {
  if (environment[name] !== expected) {
    throw new Error(`Unexpected E2E environment setting: ${name}`);
  }
}

if (!/^[a-f0-9]{128}$/i.test(environment.SESSION_SECRET)) {
  throw new Error('E2E session secret has an invalid format.');
}

for (const [name, value] of Object.entries(environment)) {
  const inherited = process.env[name];

  if (inherited !== undefined && inherited !== value) {
    throw new Error(
      `Conflicting inherited environment variable: ${name}`,
    );
  }

  process.env[name] = value;
}

const e2eDatabasePool = createE2EDatabasePool();
let removedRateLimitRecords;

try {
  removedRateLimitRecords = await resetE2EAuthRateLimits(e2eDatabasePool);
} finally {
  await e2eDatabasePool.end();
}

console.log(
  'E2E authentication rate-limit state reset; removed '
    + removedRateLimitRecords
    + ' records.',
);

console.log('E2E environment identity validated.');
console.log('Starting Resto Pro backend in isolated test mode.');

await import('../src/server.js');