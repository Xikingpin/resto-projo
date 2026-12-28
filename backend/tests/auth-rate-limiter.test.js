import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { RateLimiterPostgres, RateLimiterRes } from 'rate-limiter-flexible';

import app from '../src/app.js';
import { requestApp } from './helpers/http.js';
import pool from '../src/database/pool.js';
import { logger } from '../src/logging/logger.js';

import {
  limitRegistrationByIp,
} from '../src/modules/auth/auth-rate-limiter.js';

import { registerUser } from '../src/modules/auth/auth.service.js';
import {
  Argon2CapacityError,
  runArgon2Operation,
} from '../src/modules/auth/argon2-work-queue.js';
import { registerDatabaseTestHooks } from './helpers/database.js';

const PASSWORD = 'rate-limit-test-password-123';

function createDeferred() {
  let resolve;

  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

registerDatabaseTestHooks();

async function requestAuth(path, body, headers = {}) {
  const response = await requestApp(
    app,
    '/api/v1/auth/' + path,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        connection: 'close',
        ...headers,
      },
      body: JSON.stringify(body),
    },
  );

  const responseText = await response.text();

  return {
    status: response.status,
    headers: response.headers,
    body: responseText ? JSON.parse(responseText) : null,
  };
}

async function requestAuthRaw(path, rawBody, headers = {}) {
  const response = await requestApp(
    app,
    '/api/v1/auth/' + path,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        connection: 'close',
        ...headers,
      },
      body: rawBody,
    },
  );

  const responseText = await response.text();

  return {
    status: response.status,
    headers: response.headers,
    body: responseText ? JSON.parse(responseText) : null,
  };
}

function validRegistration(email) {
  return {
    name: 'Rate Limit Test User',
    email,
    password: PASSWORD,
  };
}

function validLogin(email) {
  return {
    email,
    password: PASSWORD,
  };
}

function assertRateLimitResponse(result) {
  assert.equal(result.status, 429);

  assert.deepEqual(result.body, {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.',
    },
  });

  const retryAfter = Number(result.headers.get('retry-after'));

  assert.ok(
    Number.isSafeInteger(retryAfter) && retryAfter >= 1,
    '429 responses must include a positive Retry-After value.',
  );

  assert.equal(result.headers.get('cache-control'), 'no-store');
}

test('configured trusted proxy CIDRs determine the client IP used for rate limiting', async () => {
  const previousTrustSetting = app.get('trust proxy');

  // The test server listens on loopback, which is the explicitly trusted proxy.
  app.set('trust proxy', ['127.0.0.1/32']);

  try {
    assert.deepEqual(app.get('trust proxy'), ['127.0.0.1/32']);

    const first = await requestAuth(
      'register',
      {},
      { 'x-forwarded-for': '198.51.100.41' },
    );

    const second = await requestAuth(
      'register',
      {},
      { 'x-forwarded-for': '198.51.100.42' },
    );

    const third = await requestAuth(
      'register',
      {},
      { 'x-forwarded-for': '198.51.100.43' },
    );

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(third.status, 400);
  } finally {
    app.set('trust proxy', previousTrustSetting);
  }
});

test('authentication IP limits run before JSON body parsing', async () => {
  const malformedBody = '{ invalid json';

  const first = await requestAuthRaw('register', malformedBody);
  const second = await requestAuthRaw('register', malformedBody);

  assert.equal(first.status, 400);
  assert.equal(second.status, 400);

  // The third request must be rejected by the earlier IP middleware.
  // If JSON parsing ran first, this would return 400 instead of 429.
  const third = await requestAuthRaw('register', malformedBody);

  assertRateLimitResponse(third);
});

test('registration succeeds below the IP limit and returns 429 after the limit', async () => {
  assert.equal(app.get('trust proxy'), false);

  const first = await requestAuth(
    'register',
    validRegistration(`register-first-${randomUUID()}@example.test`),
  );

  const second = await requestAuth(
    'register',
    validRegistration(`register-second-${randomUUID()}@example.test`),
  );

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const blocked = await requestAuth(
    'register',
    validRegistration(`register-third-${randomUUID()}@example.test`),
  );

  assertRateLimitResponse(blocked);
});

test('untrusted X-Forwarded-For headers cannot bypass the registration IP limit', async () => {
  assert.equal(app.get('trust proxy'), false);

  const first = await requestAuth(
    'register',
    {},
    { 'x-forwarded-for': '198.51.100.11' },
  );

  const second = await requestAuth(
    'register',
    {},
    { 'x-forwarded-for': '198.51.100.12' },
  );

  const third = await requestAuth(
    'register',
    {},
    { 'x-forwarded-for': '198.51.100.13' },
  );

  assert.equal(first.status, 400);
  assert.equal(second.status, 400);
  assertRateLimitResponse(third);
});

test('successful login requests are counted against the login IP limit', async () => {
  const email = `login-ip-${randomUUID()}@example.test`;

  await registerUser({
    name: 'Login IP Limit User',
    email,
    password: PASSWORD,
  });

  // The test process configures a ten-request IP limit.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await requestAuth('login', validLogin(email));

    assert.equal(
      result.status,
      200,
      `Successful login request ${attempt + 1} should be allowed.`,
    );
  }

  const blocked = await requestAuth('login', validLogin(email));

  assertRateLimitResponse(blocked);
});

test('failed login attempts receive the generic 401 response before the pair limit returns 429', async () => {
  const email = `unknown-${randomUUID()}@example.test`;

  const first = await requestAuth(
    'login',
    validLogin(email),
  );

  const second = await requestAuth(
    'login',
    validLogin(email),
  );

  assert.equal(first.status, 401);
  assert.equal(second.status, 401);

  assert.deepEqual(first.body, second.body);
  assert.equal(first.body.error.code, 'INVALID_CREDENTIALS');
  assert.equal(first.body.error.message, 'Email or password is incorrect.');

  const third = await requestAuth(
    'login',
    validLogin(email),
  );

  assertRateLimitResponse(third);
});

test('concurrent failed login requests cannot exceed the IP/email pair threshold before verification', async () => {
  const email = 'concurrent-failure-' + randomUUID() + '@example.test';

  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      requestAuth('login', validLogin(email)),
    ),
  );

  const unauthorized = results.filter((result) => result.status === 401);
  const rateLimited = results.filter((result) => result.status === 429);

  assert.equal(
    unauthorized.length,
    2,
    'Exactly the configured number of concurrent failed attempts should reach password verification.',
  );

  assert.equal(
    rateLimited.length,
    6,
    'Concurrent requests beyond the pair threshold should be rejected before password verification.',
  );

  assert.equal(
    results.every((result) => [401, 429].includes(result.status)),
    true,
  );
});

test('failed-login limits are scoped to an IP and email pair, not a global account lockout', async () => {
  const firstEmail = `pair-a-${randomUUID()}@example.test`;
  const secondEmail = `pair-b-${randomUUID()}@example.test`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const first = await requestAuth('login', validLogin(firstEmail));
    const second = await requestAuth('login', validLogin(secondEmail));

    assert.equal(first.status, 401);
    assert.equal(second.status, 401);
  }

  const firstBlocked = await requestAuth(
    'login',
    validLogin(firstEmail),
  );

  const secondBlocked = await requestAuth(
    'login',
    validLogin(secondEmail),
  );

  assertRateLimitResponse(firstBlocked);
  assertRateLimitResponse(secondBlocked);
});

test('expired failed-login counters allow authentication attempts again', async () => {
  const email = `expiry-${randomUUID()}@example.test`;

  const first = await requestAuth('login', validLogin(email));
  const second = await requestAuth('login', validLogin(email));

  assert.equal(first.status, 401);
  assert.equal(second.status, 401);

  const blocked = await requestAuth('login', validLogin(email));
  assertRateLimitResponse(blocked);

  await new Promise((resolve) => setTimeout(resolve, 1200));

  const recovered = await requestAuth('login', validLogin(email));

  assert.equal(recovered.status, 401);
  assert.equal(recovered.body.error.code, 'INVALID_CREDENTIALS');
});

test('successful login clears that IP and email failed-login counter', async () => {
  const email = `counter-reset-${randomUUID()}@example.test`;

  await registerUser({
    name: 'Counter Reset User',
    email,
    password: PASSWORD,
  });

  const failedBeforeSuccess = await requestAuth(
    'login',
    { email, password: 'incorrect-password' },
  );

  assert.equal(failedBeforeSuccess.status, 401);

  const successfulLogin = await requestAuth(
    'login',
    validLogin(email),
  );

  assert.equal(successfulLogin.status, 200);

  const firstFailure = await requestAuth(
    'login',
    { email, password: 'incorrect-password' },
  );

  const secondFailure = await requestAuth(
    'login',
    { email, password: 'incorrect-password' },
  );

  assert.equal(firstFailure.status, 401);
  assert.equal(secondFailure.status, 401);

  const blocked = await requestAuth(
    'login',
    { email, password: 'incorrect-password' },
  );

  assertRateLimitResponse(blocked);
});

test('registration returns a generic 503 when the bounded Argon2 queue is full', async () => {
  const release = createDeferred();
  const started = [
    createDeferred(),
    createDeferred(),
  ];

  const activeTasks = started.map((signal) =>
    runArgon2Operation(async () => {
      signal.resolve();
      await release.promise;
    }),
  );

  let queuedTasks = [];

  try {
    // Wait until both active slots are occupied.
    await Promise.all(started.map((signal) => signal.promise));

    // Fill every configured waiting slot.
    queuedTasks = Array.from({ length: 8 }, () =>
      runArgon2Operation(async () => {
        await release.promise;
      }),
    );

    await assert.rejects(
      runArgon2Operation(async () => 'must not start'),
      Argon2CapacityError,
    );

    const result = await requestAuth(
      'register',
      validRegistration(`argon-overload-${randomUUID()}@example.test`),
    );

    assert.equal(result.status, 503);

    assert.deepEqual(result.body, {
      error: {
        code: 'AUTHENTICATION_TEMPORARILY_UNAVAILABLE',
        message: 'Authentication is temporarily unavailable. Please try again later.',
      },
    });

    assert.equal(result.headers.get('cache-control'), 'no-store');
  } finally {
    // Always release active work and drain the queue, even if an assertion fails.
    release.resolve();
    await Promise.allSettled([...activeTasks, ...queuedTasks]);
  }
});

test('login returns a generic 503 when the bounded Argon2 queue is full and preserves earlier failure points', async () => {
  const email = 'argon-login-' + randomUUID() + '@example.test';

  await registerUser({
    name: 'Login Queue Capacity User',
    email,
    password: PASSWORD,
  });

  const priorFailure = await requestAuth(
    'login',
    { email, password: 'wrong-password-before-queue-saturation' },
  );

  assert.equal(priorFailure.status, 401);

  const release = createDeferred();
  const started = [
    createDeferred(),
    createDeferred(),
  ];

  const activeTasks = started.map((signal) =>
    runArgon2Operation(async () => {
      signal.resolve();
      await release.promise;
    }),
  );

  let queuedTasks = [];

  try {
    await Promise.all(started.map((signal) => signal.promise));

    queuedTasks = Array.from({ length: 8 }, () =>
      runArgon2Operation(async () => {
        await release.promise;
      }),
    );

    await assert.rejects(
      runArgon2Operation(async () => 'must not start'),
      Argon2CapacityError,
    );

    const result = await requestAuth('login', validLogin(email));

    assert.equal(result.status, 503);

    assert.deepEqual(result.body, {
      error: {
        code: 'AUTHENTICATION_TEMPORARILY_UNAVAILABLE',
        message: 'Authentication is temporarily unavailable. Please try again later.',
      },
    });

    assert.equal(result.headers.get('cache-control'), 'no-store');
  } finally {
    release.resolve();
    await Promise.allSettled([...activeTasks, ...queuedTasks]);
  }

  // The queue-overload attempt must refund only its own reservation.
  // The earlier wrong password still occupies one point.
  const nextFailure = await requestAuth(
    'login',
    { email, password: 'incorrect-password-after-queue-saturation' },
  );

  assert.equal(nextFailure.status, 401);

  const blocked = await requestAuth(
    'login',
    { email, password: 'another-incorrect-password' },
  );

  assertRateLimitResponse(blocked);
});

test('two independent PostgreSQL limiter instances share the same counter', async () => {
  const options = {
    storeClient: pool,
    tableName: 'auth_rate_limits',
    schemaName: 'public',
    tableCreated: true,
    clearExpiredByTimeout: false,
    keyPrefix: 'test:shared-instance:issue28',
    points: 2,
    duration: 60,
  };

  const firstInstance = new RateLimiterPostgres(options);
  const secondInstance = new RateLimiterPostgres(options);
  const key = randomUUID();

  try {
    await firstInstance.consume(key);
    await secondInstance.consume(key);

    // Read through the first instance before the limit is exceeded.
    const sharedStateBeforeRejection = await firstInstance.get(key);

    assert.equal(sharedStateBeforeRejection.consumedPoints, 2);

    // The rejected third attempt is also reflected in the adapter's counter.
    await assert.rejects(
      secondInstance.consume(key),
      (error) => error instanceof RateLimiterRes,
    );

    const sharedStateAfterRejection = await firstInstance.get(key);

    assert.ok(sharedStateAfterRejection.consumedPoints >= 2);

    console.log('PASS: Independent limiter instances observed shared PostgreSQL state.');
  } finally {
    await firstInstance.delete(key);
  }
});

test('rate-limit storage keys contain HMAC digests rather than raw client IPs', async () => {
  const clientIp = '198.51.100.77';
  const request = { ip: clientIp };

  const response = {
    set() {
      return this;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextCalled = false;

  await limitRegistrationByIp(
    request,
    response,
    () => {
      nextCalled = true;
    },
  );

  assert.equal(nextCalled, true);

  const result = await pool.query(
    `SELECT key
     FROM public.auth_rate_limits
     WHERE key LIKE 'auth:registration:ip:v1:%'`,
  );

  assert.equal(result.rowCount, 1);

  const storedKey = result.rows[0].key;

  assert.match(
    storedKey,
    /^auth:registration:ip:v1:[a-f0-9]{64}$/,
  );
  assert.equal(storedKey.includes(clientIp), false);
});

test('login failure storage keys contain neither raw client IP nor email', async () => {
  const email = 'private-login-key-' + randomUUID() + '@example.test';

  const response = await requestAuth('login', validLogin(email));

  assert.equal(response.status, 401);

  const result = await pool.query(
    "SELECT key FROM public.auth_rate_limits WHERE key LIKE 'auth:login:failure:v1:%'",
  );

  assert.equal(result.rowCount, 1);

  const storedKey = result.rows[0].key;

  assert.match(
    storedKey,
    /^auth:login:failure:v1:[a-f0-9]{64}$/,
  );

  assert.equal(storedKey.includes(email), false);
  assert.equal(storedKey.includes('127.0.0.1'), false);
});

test('rate-limit storage failures fail closed and log no sensitive request data', async () => {
  const originalQuery = pool.query;
  const originalLoggerError = logger.error;

  const sensitiveIp = '203.0.113.91';
  const secretMarker = 'private-rate-limit-test-marker';
  const logs = [];

  const response = {
    headers: {},
    statusCode: null,
    body: null,

    set(name, value) {
      this.headers[name] = value;
      return this;
    },

    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },

    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextCalled = false;

  pool.query = async () => {
    throw new Error(`${secretMarker} ${sensitiveIp}`);
  };

  logger.error = (...args) => {
    logs.push(args);
  };

  try {
    await limitRegistrationByIp(
      { ip: sensitiveIp },
      response,
      () => {
        nextCalled = true;
      },
    );
  } finally {
    pool.query = originalQuery;
    logger.error = originalLoggerError;
  }

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 503);

  assert.deepEqual(response.body, {
    error: {
      code: 'AUTHENTICATION_TEMPORARILY_UNAVAILABLE',
      message: 'Authentication is temporarily unavailable. Please try again later.',
    },
  });

  assert.deepEqual(logs, [
    [
      { event: 'auth.rate_limit.storage_failed' },
      'Authentication rate-limit storage operation failed.',
    ],
  ]);

  const serializedLogs = JSON.stringify(logs);

  assert.equal(serializedLogs.includes(secretMarker), false);
  assert.equal(serializedLogs.includes(sensitiveIp), false);
});
test('invalid registration and login inputs use the centralized validation error contract', async () => {
  const invalidRegistration = await requestAuth('register', {});

  assert.equal(invalidRegistration.status, 400);
  assert.deepEqual(invalidRegistration.body, {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'The registration details are invalid.',
    },
  });

  const invalidLogin = await requestAuth('login', {});

  assert.equal(invalidLogin.status, 400);
  assert.deepEqual(invalidLogin.body, {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'The login details are invalid.',
    },
  });
});
