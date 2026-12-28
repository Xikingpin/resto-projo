import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const backendRoot = fileURLToPath(new URL('../', import.meta.url));

const baseEnvironment = {
  NODE_ENV: 'production',
  DB_HOST: '127.0.0.1',
  DB_NAME: 'resto_projo_security_config_test',
  DB_APP_USER: 'resto_projo_test_app',
  DB_APP_PASSWORD: 'security-config-test-password',
  SESSION_SECRET: 'a'.repeat(128),
  TRUSTED_PROXY_CIDRS: '',
  APP_ALLOWED_ORIGINS: 'https://app.example.test',
};

const inspectionScript = [
  "import { env } from './src/config/env.js';",
  'process.stdout.write(JSON.stringify({',
  '  nodeEnv: env.nodeEnv,',
  '  allowedOrigins: env.security.allowedOrigins,',
  '  cookieName: env.session.cookieName,',
  '  secureCookies: env.session.secureCookies,',
  '  trustedProxyCidrs: env.trustedProxyCidrs,',
  '}));',
].join('\n');

function runConfiguration(overrides = {}) {
  const childEnvironment = {
    ...process.env,
    ...baseEnvironment,
    ...overrides,
  };

  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', inspectionScript],
    {
      cwd: backendRoot,
      env: childEnvironment,
      encoding: 'utf8',
      timeout: 10000,
    },
  );

  assert.equal(
    result.error,
    undefined,
    result.error?.message ?? 'Child Node process could not be started.',
  );

  return result;
}

function loadConfiguration(overrides = {}) {
  const result = runConfiguration(overrides);

  assert.equal(
    result.status,
    0,
    result.stderr || 'Environment configuration unexpectedly failed.',
  );

  return JSON.parse(result.stdout);
}

function assertConfigurationRejected(overrides, expectedMessage) {
  const result = runConfiguration(overrides);

  assert.notEqual(
    result.status,
    0,
    'Invalid configuration unexpectedly loaded successfully.',
  );

  assert.match(result.stderr, expectedMessage);
}

test('production configuration requires explicit trusted origins', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: '',
    },
    /APP_ALLOWED_ORIGINS must contain one or more trusted HTTP\(S\) origins/,
  );
});

test('production uses HTTPS origins and the secure __Host session cookie', () => {
  const configuration = loadConfiguration({
    APP_ALLOWED_ORIGINS:
      'https://app.example.test,https://admin.example.test',
  });

  assert.equal(configuration.nodeEnv, 'production');

  assert.deepEqual(
    configuration.allowedOrigins,
    [
      'https://app.example.test',
      'https://admin.example.test',
    ],
  );

  assert.equal(configuration.cookieName, '__Host-resto.sid');
  assert.equal(configuration.secureCookies, true);
});

test('production rejects HTTP origins', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: 'http://app.example.test',
    },
    /canonical HTTPS origins in production/,
  );
});

test('production rejects origin paths', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: 'https://app.example.test/dashboard',
    },
    /canonical HTTPS origins in production/,
  );
});

test('production rejects origin credentials', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: 'https://user:password@app.example.test',
    },
    /canonical HTTPS origins in production/,
  );
});

test('production rejects non-HTTP protocols', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: 'ftp://app.example.test',
    },
    /canonical HTTPS origins in production/,
  );
});

test('production rejects duplicate allowed origins', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS:
        'https://app.example.test,https://app.example.test',
    },
    /contains duplicate origins/,
  );
});

test('production rejects empty entries', () => {
  assertConfigurationRejected(
    {
      APP_ALLOWED_ORIGINS: 'https://app.example.test,',
    },
    /contains an empty entry/,
  );
});

test('test configuration permits its explicit local HTTP origin without Secure cookies', () => {
  const configuration = loadConfiguration({
    NODE_ENV: 'test',
    APP_ALLOWED_ORIGINS: 'http://127.0.0.1:5173',
  });

  assert.equal(configuration.nodeEnv, 'test');

  assert.deepEqual(
    configuration.allowedOrigins,
    ['http://127.0.0.1:5173'],
  );

  assert.equal(configuration.cookieName, 'resto.sid');
  assert.equal(configuration.secureCookies, false);
});

test('production proxy networks remain explicitly configurable', () => {
  const configuration = loadConfiguration({
    APP_ALLOWED_ORIGINS: 'https://app.example.test',
    TRUSTED_PROXY_CIDRS: '127.0.0.1/32',
  });

  assert.deepEqual(
    configuration.trustedProxyCidrs,
    ['127.0.0.1/32'],
  );
});
