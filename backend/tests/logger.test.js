import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { test } from 'node:test';

import { env } from '../src/config/env.js';
import {
  createLogger,
  logger,
} from '../src/logging/logger.js';

function createCapture(level = 'trace') {
  let output = '';

  const destination = new Writable({
    write(chunk, encoding, callback) {
      output += chunk.toString('utf8');
      callback();
    },
  });

  const instance = createLogger({
    level,
    destination,
  });

  return {
    logger: instance,
    get output() {
      return output;
    },
  };
}

function parseRecords(output) {
  const lines = output
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);

  return lines.map((line) => JSON.parse(line));
}

async function allowOutputToFlush() {
  await new Promise((resolve) => setImmediate(resolve));
}

test('application logger uses the validated environment log level', () => {
  assert.equal(logger.level, env.logLevel);
});

test('logger writes structured JSON with stable service metadata', async () => {
  const capture = createCapture('info');

  capture.logger.info(
    {
      event: 'application_started',
      operation: 'http_server_start',
      port: 5000,
    },
    'Backend started',
  );

  await allowOutputToFlush();

  const records = parseRecords(capture.output);

  assert.equal(records.length, 1);

  assert.equal(records[0].level, 30);
  assert.equal(records[0].service, 'resto-projo');
  assert.equal(records[0].event, 'application_started');
  assert.equal(records[0].operation, 'http_server_start');
  assert.equal(records[0].port, 5000);
  assert.equal(records[0].msg, 'Backend started');
  assert.equal(typeof records[0].time, 'number');
});

test('logger filters records below the configured level', async () => {
  const capture = createCapture('warn');

  capture.logger.debug({ event: 'debug_probe' }, 'Debug');
  capture.logger.info({ event: 'info_probe' }, 'Information');
  capture.logger.warn({ event: 'warning_probe' }, 'Warning');
  capture.logger.error({ event: 'error_probe' }, 'Error');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);

  assert.deepEqual(
    records.map((record) => record.event),
    ['warning_probe', 'error_probe'],
  );

  assert.deepEqual(
    records.map((record) => record.level),
    [40, 50],
  );
});

test('logger redacts password, password-hash and credential variants', async () => {
  const capture = createCapture();

  const payload = {
    event: 'credential_redaction_probe',
    password: 'plain-password-secret',
    passwordHash: 'camel-password-hash-secret',
    password_hash: 'snake-password-hash-secret',
    currentPassword: 'current-password-secret',
    newPassword: 'new-password-secret',
    confirmPassword: 'confirmation-password-secret',

    credentials: {
      password: 'nested-password-secret',
      passwordHash: 'nested-hash-secret',
      password_hash: 'nested-snake-hash-secret',
    },

    user: {
      password: 'user-password-secret',
      passwordHash: 'user-hash-secret',
      password_hash: 'user-snake-hash-secret',
    },

    safeMetadata: 'visible-operation-metadata',
  };

  capture.logger.info(payload, 'Credential redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const record = records[0];

  const secretValues = [
    'plain-password-secret',
    'camel-password-hash-secret',
    'snake-password-hash-secret',
    'current-password-secret',
    'new-password-secret',
    'confirmation-password-secret',
    'nested-password-secret',
    'nested-hash-secret',
    'nested-snake-hash-secret',
    'user-password-secret',
    'user-hash-secret',
    'user-snake-hash-secret',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Password value leaked into log output: ${secret}`,
    );
  }

  assert.equal(record.password, '[REDACTED]');
  assert.equal(record.passwordHash, '[REDACTED]');
  assert.equal(record.password_hash, '[REDACTED]');
  assert.equal(record.credentials.password, '[REDACTED]');
  assert.equal(record.credentials.passwordHash, '[REDACTED]');
  assert.equal(record.credentials.password_hash, '[REDACTED]');
  assert.equal(record.user.password, '[REDACTED]');
  assert.equal(record.user.passwordHash, '[REDACTED]');
  assert.equal(record.user.password_hash, '[REDACTED]');

  assert.equal(
    record.safeMetadata,
    'visible-operation-metadata',
  );
});

test('logger redacts authentication headers, cookies and CSRF tokens', async () => {
  const capture = createCapture();

  capture.logger.warn({
    event: 'header_redaction_probe',

    authorization: 'root-auth-secret',
    Authorization: 'root-upper-auth-secret',

    headers: {
      authorization: 'lower-header-auth-secret',
      Authorization: 'upper-header-auth-secret',
      cookie: 'lower-cookie-secret',
      Cookie: 'upper-cookie-secret',
      'set-cookie': 'lower-set-cookie-secret',
      'Set-Cookie': 'upper-set-cookie-secret',
      'x-csrf-token': 'lower-csrf-secret',
      'X-CSRF-Token': 'upper-csrf-secret',
    },

    cookie: 'cookie-field-secret',
    cookies: 'cookies-field-secret',
    token: 'generic-token-secret',
  }, 'Header redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const record = records[0];

  const secretValues = [
    'root-auth-secret',
    'root-upper-auth-secret',
    'lower-header-auth-secret',
    'upper-header-auth-secret',
    'lower-cookie-secret',
    'upper-cookie-secret',
    'lower-set-cookie-secret',
    'upper-set-cookie-secret',
    'lower-csrf-secret',
    'upper-csrf-secret',
    'cookie-field-secret',
    'cookies-field-secret',
    'generic-token-secret',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Authentication secret leaked into log output: ${secret}`,
    );
  }

  assert.equal(record.headers.authorization, '[REDACTED]');
  assert.equal(record.headers.Authorization, '[REDACTED]');
  assert.equal(record.headers.cookie, '[REDACTED]');
  assert.equal(record.headers.Cookie, '[REDACTED]');
  assert.equal(record.headers['set-cookie'], '[REDACTED]');
  assert.equal(record.headers['Set-Cookie'], '[REDACTED]');
  assert.equal(record.headers['x-csrf-token'], '[REDACTED]');
  assert.equal(record.headers['X-CSRF-Token'], '[REDACTED]');
  assert.equal(record.token, '[REDACTED]');
});

test('logger redacts credentials inside common req and request wrappers', async () => {
  const capture = createCapture();

  const payload = {
    req: {
      headers: {
        authorization: 'req-auth-wrapper-secret',
        cookie: 'req-cookie-wrapper-secret',
        'x-csrf-token': 'req-csrf-wrapper-secret',
      },
      session: {
        id: 'req-session-id-wrapper-secret',
        cookie: 'req-session-cookie-wrapper-secret',
      },
      cookies: {
        session: 'req-cookies-wrapper-secret',
      },
    },

    request: {
      headers: {
        authorization: 'request-auth-wrapper-secret',
        cookie: 'request-cookie-wrapper-secret',
        'x-csrf-token': 'request-csrf-wrapper-secret',
      },
      session: {
        id: 'request-session-id-wrapper-secret',
        cookie: 'request-session-cookie-wrapper-secret',
      },
      cookies: {
        session: 'request-cookies-wrapper-secret',
      },
    },

    safeMetadata: 'visible-request-operation',
  };

  capture.logger.warn(payload, 'Request wrapper redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const record = records[0];

  const secretValues = [
    'req-auth-wrapper-secret',
    'req-cookie-wrapper-secret',
    'req-csrf-wrapper-secret',
    'req-session-id-wrapper-secret',
    'req-session-cookie-wrapper-secret',
    'req-cookies-wrapper-secret',
    'request-auth-wrapper-secret',
    'request-cookie-wrapper-secret',
    'request-csrf-wrapper-secret',
    'request-session-id-wrapper-secret',
    'request-session-cookie-wrapper-secret',
    'request-cookies-wrapper-secret',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Request-wrapper secret leaked into log output: ${secret}`,
    );
  }

  for (const wrapper of ['req', 'request']) {
    assert.equal(record[wrapper].headers.authorization, '[REDACTED]');
    assert.equal(record[wrapper].headers.cookie, '[REDACTED]');
    assert.equal(record[wrapper].headers['x-csrf-token'], '[REDACTED]');
    assert.equal(record[wrapper].session.id, '[REDACTED]');
    assert.equal(record[wrapper].session.cookie, '[REDACTED]');
    assert.equal(record[wrapper].cookies, '[REDACTED]');
  }

  assert.equal(record.safeMetadata, 'visible-request-operation');
});
test('logger redacts session identifiers and cryptographic secrets', async () => {
  const capture = createCapture();

  capture.logger.error({
    event: 'session_redaction_probe',

    sessionId: 'camel-session-id-secret',
    sessionID: 'upper-session-id-secret',
    session_id: 'snake-session-id-secret',

    session: {
      id: 'nested-session-id-secret',
      cookie: 'nested-session-cookie-secret',
    },

    csrfToken: 'camel-csrf-token-secret',
    csrf_token: 'snake-csrf-token-secret',

    accessToken: 'camel-access-token-secret',
    access_token: 'snake-access-token-secret',

    refreshToken: 'camel-refresh-token-secret',
    refresh_token: 'snake-refresh-token-secret',

    apiKey: 'camel-api-key-secret',
    api_key: 'snake-api-key-secret',

    secret: 'generic-secret',
    sessionSecret: 'session-signing-secret',
  }, 'Session redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const record = records[0];

  const secretValues = [
    'camel-session-id-secret',
    'upper-session-id-secret',
    'snake-session-id-secret',
    'nested-session-id-secret',
    'nested-session-cookie-secret',
    'camel-csrf-token-secret',
    'snake-csrf-token-secret',
    'camel-access-token-secret',
    'snake-access-token-secret',
    'camel-refresh-token-secret',
    'snake-refresh-token-secret',
    'camel-api-key-secret',
    'snake-api-key-secret',
    'generic-secret',
    'session-signing-secret',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Session or cryptographic secret leaked: ${secret}`,
    );
  }

  assert.equal(record.sessionId, '[REDACTED]');
  assert.equal(record.sessionID, '[REDACTED]');
  assert.equal(record.session_id, '[REDACTED]');
  assert.equal(record.session.id, '[REDACTED]');
  assert.equal(record.session.cookie, '[REDACTED]');
  assert.equal(record.csrfToken, '[REDACTED]');
  assert.equal(record.csrf_token, '[REDACTED]');
  assert.equal(record.accessToken, '[REDACTED]');
  assert.equal(record.access_token, '[REDACTED]');
  assert.equal(record.refreshToken, '[REDACTED]');
  assert.equal(record.refresh_token, '[REDACTED]');
  assert.equal(record.apiKey, '[REDACTED]');
  assert.equal(record.api_key, '[REDACTED]');
  assert.equal(record.secret, '[REDACTED]');
  assert.equal(record.sessionSecret, '[REDACTED]');
});

test('logger redacts database credentials and connection strings', async () => {
  const capture = createCapture();

  capture.logger.error({
    event: 'database_redaction_probe',

    connectionString: 'root-db-secret',
    connection_string: 'root-snake-db-secret',
    databaseUrl: 'root-database-url-secret',
    database_url: 'root-snake-database-url-secret',

    database: {
      password: 'database-password-secret',
      connectionString: 'nested-db-secret',
      connection_string: 'nested-snake-db-secret',
    },

    safeMetadata: {
      operation: 'database_query',
      errorCode: '08006',
    },
  }, 'Database redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const record = records[0];

  const secretValues = [
    'root-db-secret',
    'root-snake-db-secret',
    'root-database-url-secret',
    'root-snake-database-url-secret',
    'database-password-secret',
    'nested-db-secret',
    'nested-snake-db-secret',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Database secret leaked into log output: ${secret}`,
    );
  }

  assert.equal(record.connectionString, '[REDACTED]');
  assert.equal(record.connection_string, '[REDACTED]');
  assert.equal(record.databaseUrl, '[REDACTED]');
  assert.equal(record.database_url, '[REDACTED]');
  assert.equal(record.database.password, '[REDACTED]');
  assert.equal(record.database.connectionString, '[REDACTED]');
  assert.equal(record.database.connection_string, '[REDACTED]');

  assert.deepEqual(record.safeMetadata, {
    operation: 'database_query',
    errorCode: '08006',
  });
});

test('logger defensively redacts explicit error and err messages', async () => {
  const capture = createCapture();

  capture.logger.error({
    event: 'error_redaction_probe',
    error: {
      type: 'DatabaseError',
      message: 'sensitive-error-message-marker',
    },
    err: {
      type: 'UnexpectedError',
      message: 'sensitive-err-message-marker',
    },
  }, 'Error redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  assert.equal(
    capture.output.includes('sensitive-error-message-marker'),
    false,
  );

  assert.equal(
    capture.output.includes('sensitive-err-message-marker'),
    false,
  );

  assert.equal(records[0].error.message, '[REDACTED]');
  assert.equal(records[0].err.message, '[REDACTED]');
});

test('redaction does not mutate the original log metadata object', async () => {
  const capture = createCapture();

  const payload = {
    event: 'immutability_probe',
    password: 'original-secret-value',
    nested: {
      password_hash: 'original-hash-value',
    },
  };

  capture.logger.info(payload, 'Immutability probe');

  await allowOutputToFlush();

  assert.equal(payload.password, 'original-secret-value');
  assert.equal(payload.nested.password_hash, 'original-hash-value');

  assert.equal(
    capture.output.includes('original-secret-value'),
    false,
  );

  assert.equal(
    capture.output.includes('original-hash-value'),
    false,
  );
});

test('logger redacts password fields at one and two nested levels without mutation', async () => {
  const capture = createCapture();

  const payload = {
    event: 'nested_password_redaction_probe',
    nested: {
      password: 'one-level-password-marker',
      passwordHash: 'one-level-password-hash-marker',
      password_hash: 'one-level-snake-hash-marker',
      safeMetadata: 'visible-nested-metadata',
      credentials: {
        password: 'two-level-password-marker',
        passwordHash: 'two-level-password-hash-marker',
        password_hash: 'two-level-snake-hash-marker',
      },
    },
  };

  const originalPayload = structuredClone(payload);

  capture.logger.info(payload, 'Nested password redaction probe');

  await allowOutputToFlush();

  const records = parseRecords(capture.output);
  assert.equal(records.length, 1);

  const secretValues = [
    'one-level-password-marker',
    'one-level-password-hash-marker',
    'one-level-snake-hash-marker',
    'two-level-password-marker',
    'two-level-password-hash-marker',
    'two-level-snake-hash-marker',
  ];

  for (const secret of secretValues) {
    assert.equal(
      capture.output.includes(secret),
      false,
      `Nested password value leaked into log output: ${secret}`,
    );
  }

  assert.deepEqual(records[0].nested, {
    password: '[REDACTED]',
    passwordHash: '[REDACTED]',
    password_hash: '[REDACTED]',
    safeMetadata: 'visible-nested-metadata',
    credentials: {
      password: '[REDACTED]',
      passwordHash: '[REDACTED]',
      password_hash: '[REDACTED]',
    },
  });

  assert.deepEqual(
    payload,
    originalPayload,
    'Redaction must not mutate the original metadata object.',
  );
});
