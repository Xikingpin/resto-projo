import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const backendRoot = fileURLToPath(new URL('../', import.meta.url));

const baseEnvironment = {
  DB_HOST: '127.0.0.1',
  DB_NAME: 'resto_projo_logging_config_test',
  DB_APP_USER: 'resto_projo_test_app',
  DB_APP_PASSWORD: 'logging-config-test-password',
  SESSION_SECRET: 'a'.repeat(128),
  TRUSTED_PROXY_CIDRS: '',
};

const inspectionScript = [
  "import { env } from './src/config/env.js';",
  'process.stdout.write(env.logLevel);',
].join('\n');

function runConfiguration(nodeEnv, overrides = {}, removeLogLevel = false) {
  const environment = {
    ...process.env,
    ...baseEnvironment,
    NODE_ENV: nodeEnv,
    APP_ALLOWED_ORIGINS: nodeEnv === 'production'
      ? 'https://app.example.test'
      : 'http://127.0.0.1:5173',
    ...overrides,
  };

  if (removeLogLevel) {
    delete environment.LOG_LEVEL;
  }

  return spawnSync(
    process.execPath,
    ['--input-type=module', '-e', inspectionScript],
    {
      cwd: backendRoot,
      env: environment,
      encoding: 'utf8',
      timeout: 10000,
    },
  );
}

function assertDefaultLevel(environment, expected) {
  const result = runConfiguration(environment, {}, true);

  assert.equal(
    result.error,
    undefined,
    result.error?.message ?? 'Could not start configuration process.',
  );

  assert.equal(
    result.status,
    0,
    result.stderr || 'Environment configuration failed.',
  );

  assert.equal(result.stdout, expected);
}

function assertInvalidLevel(value) {
  const result = runConfiguration('test', {
    LOG_LEVEL: value,
  });

  assert.equal(
    result.error,
    undefined,
    result.error?.message ?? 'Could not start configuration process.',
  );

  assert.notEqual(
    result.status,
    0,
    `Invalid log level was accepted: ${value}`,
  );

  assert.match(result.stderr, /LOG_LEVEL must be one of/);
}

test('development defaults to debug', () => {
  assertDefaultLevel('development', 'debug');
});

test('test defaults to silent', () => {
  assertDefaultLevel('test', 'silent');
});

test('production defaults to info', () => {
  assertDefaultLevel('production', 'info');
});

test('accepts all seven Pino levels', () => {
  for (const level of [
    'fatal',
    'error',
    'warn',
    'info',
    'debug',
    'trace',
    'silent',
  ]) {
    const result = runConfiguration('test', { LOG_LEVEL: level });

    assert.equal(
      result.error,
      undefined,
      result.error?.message ?? 'Could not start configuration process.',
    );

    assert.equal(
      result.status,
      0,
      result.stderr || `Failed to accept ${level}.`,
    );

    assert.equal(result.stdout, level);
  }
});

test('rejects an unsupported level', () => {
  assertInvalidLevel('verbose');
});

test('rejects incorrectly cased levels', () => {
  assertInvalidLevel('INFO');
});

test('rejects an empty level', () => {
  assertInvalidLevel('');
});