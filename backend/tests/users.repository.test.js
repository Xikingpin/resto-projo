import app from '../src/app.js';
import assert from 'node:assert/strict';
import argon2 from 'argon2';
import { after, before, beforeEach, test } from 'node:test';

import { env } from '../src/config/env.js';
import pool from '../src/database/pool.js';

import {
  registerUser,
  authenticateUser,
  AuthenticationError,
} from '../src/modules/auth/auth.service.js';
import { findUserCredentialsByEmail } from '../src/modules/auth/auth.repository.js';

import {
  createUser,
  findUserById,
  findUserByEmail,
} from '../src/modules/users/users.repository.js';

async function postRegistrationRequest(body) {
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const { port } = server.address();

  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/auth/register`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          connection: 'close',
        },
        body: typeof body === 'string'
          ? body
          : JSON.stringify(body),
      },
    );

    const responseText = await response.text();

    return {
      status: response.status,
      body: responseText ? JSON.parse(responseText) : null,
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

async function requestApi(path, options = {}) {
  const {
    method = 'GET',
    body,
    cookie,
    headers = {},
  } = options;

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const { port } = server.address();

  try {
    const requestHeaders = {
      connection: 'close',
      ...headers,
    };

    if (body !== undefined) {
      requestHeaders['content-type'] = 'application/json';
    }

    if (cookie) {
      requestHeaders.cookie = cookie;
    }

    const response = await fetch(
      `http://127.0.0.1:${port}${path}`,
      {
        method,
        headers: requestHeaders,
        body: body === undefined
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
      },
    );

    const responseText = await response.text();
    const setCookie = response.headers.get('set-cookie');

    return {
      status: response.status,
      body: responseText ? JSON.parse(responseText) : null,
      setCookie,
      cookie: setCookie
        ? setCookie.split(';', 1)[0]
        : null,
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

function sessionIdFromCookie(cookie) {
  if (typeof cookie !== 'string') {
    throw new TypeError('A session cookie is required.');
  }

  const separator = cookie.indexOf('=');

  if (separator < 0) {
    throw new Error('Invalid session cookie.');
  }

  const signedValue = decodeURIComponent(cookie.slice(separator + 1));

  if (!signedValue.startsWith('s:')) {
    throw new Error('The session cookie is not signed.');
  }

  const signatureSeparator = signedValue.lastIndexOf('.');

  if (signatureSeparator <= 2) {
    throw new Error('Invalid signed session identifier.');
  }

  return signedValue.slice(2, signatureSeparator);
}
// This is a format-only fixture for repository tests, not a real password hash.
const TEST_PASSWORD_HASH = '$argon2id$test-only-fixture';

const DEFAULT_USER = {
  name: 'Henry Saya',
  email: 'henry@example.com',
  passwordHash: TEST_PASSWORD_HASH,
};

// Prevent tests from accidentally modifying development data.
before(async () => {
  assert.equal(env.nodeEnv, 'test');
  assert.equal(env.database.name, 'resto_projo_test');

  const { rows } = await pool.query(`
    SELECT current_database() AS database,
           current_user AS user
  `);

  assert.equal(rows[0].database, 'resto_projo_test');
  assert.equal(rows[0].user, 'resto_projo_app');
});

// Each test starts with empty restaurant, membership, session, and user tables.
// DELETE is used because the application role does not have TRUNCATE.
beforeEach(async () => {
  assert.equal(env.database.name, 'resto_projo_test');

  await pool.query('DELETE FROM public.restaurant_memberships');
  await pool.query('DELETE FROM public.restaurants');
  await pool.query('DELETE FROM public.user_sessions');
  await pool.query('DELETE FROM public.users');
});

after(async () => {
  try {
    if (
      env.nodeEnv === 'test' &&
      env.database.name === 'resto_projo_test'
    ) {
      const { rows } = await pool.query(
        'SELECT current_database() AS database, current_user AS user',
      );

      if (
        rows[0].database === 'resto_projo_test' &&
        rows[0].user === 'resto_projo_app'
      ) {
        await pool.query('DELETE FROM public.restaurant_memberships');
        await pool.query('DELETE FROM public.restaurants');
        await pool.query('DELETE FROM public.user_sessions');
        await pool.query('DELETE FROM public.users');
      }
    }
  } finally {
    await pool.end();
  }
});

test('creates a user with normalized values and generated fields', async () => {
  const user = await createUser({
    ...DEFAULT_USER,
    name: '  Henry Saya  ',
    email: '  HENRY@EXAMPLE.COM  ',
  });

  assert.match(
    user.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );

  assert.equal(user.name, 'Henry Saya');
  assert.equal(user.email, 'henry@example.com');

  assert.ok(user.created_at instanceof Date);
  assert.ok(user.updated_at instanceof Date);

  assert.equal(
    Object.hasOwn(user, 'password_hash'),
    false,
  );
});

test('finds users using their UUID', async () => {
  const createdUser = await createUser(DEFAULT_USER);

  const foundUser = await findUserById(createdUser.id);

  assert.equal(foundUser.id, createdUser.id);
  assert.equal(foundUser.email, DEFAULT_USER.email);
});

test('finds users using a normalized email address', async () => {
  const createdUser = await createUser(DEFAULT_USER);

  const foundUser = await findUserByEmail(' HENRY@EXAMPLE.COM ');

  assert.equal(foundUser.id, createdUser.id);
});

test('returns null when a user does not exist', async () => {
  const foundUser = await findUserByEmail('unknown@example.com');

  assert.equal(foundUser, null);
});

test('rejects duplicate normalized email addresses', async () => {
  await createUser(DEFAULT_USER);

  await assert.rejects(
    createUser({
      ...DEFAULT_USER,
      name: 'Another User',
      email: ' HENRY@EXAMPLE.COM ',
    }),
    (error) => error.code === '23505',
  );
});

test('rejects plaintext passwords', async () => {
  await assert.rejects(
    createUser({
      name: 'Test User',
      email: 'test@example.com',
      password: 'plaintext-password',
      passwordHash: TEST_PASSWORD_HASH,
    }),
    { name: 'TypeError' },
  );
});

test('rejects values that are not Argon2id encoded hashes', async () => {
  await assert.rejects(
    createUser({
      ...DEFAULT_USER,
      passwordHash: 'plaintext-password',
    }),
    { name: 'TypeError' },
  );
});

test('rejects empty names and email addresses', async () => {
  await assert.rejects(
    createUser({
      ...DEFAULT_USER,
      name: '   ',
    }),
    { name: 'TypeError' },
  );

  await assert.rejects(
    createUser({
      ...DEFAULT_USER,
      email: '   ',
    }),
    { name: 'TypeError' },
  );
});

test('database rejects emails that bypass normalization', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO public.users (name, email, password_hash)
       VALUES ($1, $2, $3)`,
      ['Test User', 'HENRY@EXAMPLE.COM', TEST_PASSWORD_HASH],
    ),
    (error) => error.code === '23514',
  );
});

test('database rejects empty names', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO public.users (name, email, password_hash)
       VALUES ($1, $2, $3)`,
      ['   ', 'test@example.com', TEST_PASSWORD_HASH],
    ),
    (error) => error.code === '23514',
  );
});

test('database rejects invalid password hash formats', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO public.users (name, email, password_hash)
       VALUES ($1, $2, $3)`,
      ['Test User', 'test@example.com', 'plaintext-password'],
    ),
    (error) => error.code === '23514',
  );
});

test('automatically updates updated_at when a user changes', async () => {
  const createdUser = await createUser(DEFAULT_USER);

  // Give PostgreSQL a distinct transaction timestamp.
  await pool.query('SELECT pg_sleep(0.03)');

  const { rows } = await pool.query(
    `UPDATE public.users
     SET name = $1
     WHERE id = $2
     RETURNING created_at, updated_at`,
    ['Henry Updated', createdUser.id],
  );

  assert.equal(rows.length, 1);

  assert.ok(
    rows[0].updated_at.getTime() >
    rows[0].created_at.getTime(),
  );
});

test('does not expose password hashes when retrieving users', async () => {
  const createdUser = await createUser(DEFAULT_USER);

  const foundUser = await findUserById(createdUser.id);

  assert.equal(
    Object.hasOwn(foundUser, 'password_hash'),
    false,
  );
});


const REGISTRATION_PASSWORD = 'correct horse battery staple 123';

test('registers a user and stores a valid Argon2id password hash', async () => {
  const user = await registerUser({
    name: 'Registration Test',
    email: 'registration@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const { rows } = await pool.query(
    'SELECT password_hash FROM public.users WHERE id = $1',
    [user.id],
  );

  assert.equal(rows.length, 1);
  assert.ok(rows[0].password_hash.startsWith('$argon2id$'));

  assert.equal(
    await argon2.verify(rows[0].password_hash, REGISTRATION_PASSWORD),
    true,
  );

  assert.equal(user.name, 'Registration Test');
  assert.equal(user.email, 'registration@example.com');
});

test('does not return a password or password hash after registration', async () => {
  const user = await registerUser({
    name: 'Response Test',
    email: 'response@example.com',
    password: REGISTRATION_PASSWORD,
  });

  assert.equal(Object.hasOwn(user, 'password'), false);
  assert.equal(Object.hasOwn(user, 'password_hash'), false);
  assert.equal(Object.hasOwn(user, 'passwordHash'), false);
});

test('rejects registration when the email already exists', async () => {
  const registration = {
    name: 'Duplicate Test',
    email: 'duplicate@example.com',
    password: REGISTRATION_PASSWORD,
  };

  await registerUser(registration);

  await assert.rejects(
    registerUser(registration),
    (error) =>
      error.name === 'RegistrationError' &&
      error.code === 'EMAIL_ALREADY_EXISTS',
  );
});

test('allows only one account when duplicate registrations happen concurrently', async () => {
  const registration = {
    name: 'Concurrent Test',
    email: 'concurrent@example.com',
    password: REGISTRATION_PASSWORD,
  };

  const results = await Promise.allSettled([
    registerUser(registration),
    registerUser(registration),
  ]);

  const successful = results.filter(
    (result) => result.status === 'fulfilled',
  );

  const rejected = results.filter(
    (result) => result.status === 'rejected',
  );

  assert.equal(successful.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(
    rejected[0].reason.code,
    'EMAIL_ALREADY_EXISTS',
  );

  const { rows } = await pool.query(
    'SELECT COUNT(*)::integer AS count FROM public.users WHERE email = $1',
    [registration.email],
  );

  assert.equal(rows[0].count, 1);
});


test("HTTP registration returns 201 with a safe user response", async () => {
  const result = await postRegistrationRequest({
    name: "HTTP Registration",
    email: "http-registration@example.com",
    password: REGISTRATION_PASSWORD,
  });

  assert.equal(result.status, 201);
  assert.deepEqual(Object.keys(result.body), ["data"]);
  assert.deepEqual(
    Object.keys(result.body.data).sort(),
    ["created_at", "email", "id", "name"],
  );
  assert.equal(result.body.data.name, "HTTP Registration");
  assert.equal(result.body.data.email, "http-registration@example.com");
  assert.ok(!Number.isNaN(Date.parse(result.body.data.created_at)));
});

test("HTTP registration returns 400 for invalid registration data", async () => {
  const result = await postRegistrationRequest({
    name: "",
    email: "not-an-email",
    password: "short",
  });

  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, "VALIDATION_ERROR");
});

test("HTTP registration returns 400 for malformed JSON", async () => {
  const result = await postRegistrationRequest("{ invalid json");

  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, "VALIDATION_ERROR");
});

test("HTTP registration returns 409 for an existing email", async () => {
  const registration = {
    name: "Duplicate HTTP Test",
    email: "http-duplicate@example.com",
    password: REGISTRATION_PASSWORD,
  };

  const first = await postRegistrationRequest(registration);
  const second = await postRegistrationRequest(registration);

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, "EMAIL_ALREADY_EXISTS");
});

test("HTTP registration returns 413 when the request body is too large", async () => {
  const result = await postRegistrationRequest({
    name: "A".repeat(17000),
    email: "large-request@example.com",
    password: REGISTRATION_PASSWORD,
  });

  assert.equal(result.status, 413);
  assert.equal(result.body.error.code, "PAYLOAD_TOO_LARGE");
});
test('HTTP registration returns a generic 500 response without exposing internal errors', async () => {
  const originalQuery = pool.query;

  pool.query = async () => {
    throw new Error('sensitive database details');
  };

  try {
    const result = await postRegistrationRequest({
      name: 'Server Error Test',
      email: 'server-error@example.com',
      password: REGISTRATION_PASSWORD,
    });

    assert.equal(result.status, 500);

    assert.deepEqual(result.body, {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
      },
    });

    assert.equal(
      JSON.stringify(result.body).includes('sensitive database details'),
      false,
    );
  } finally {
    pool.query = originalQuery;
  }
});

test('authentication lookup returns credentials for password verification only', async () => {
  const createdUser = await createUser({
    ...DEFAULT_USER,
    email: 'AUTH-LOOKUP@example.com',
  });

  const credentials = await findUserCredentialsByEmail(
    ' AUTH-LOOKUP@example.com ',
  );

  assert.ok(credentials);
  assert.equal(credentials.id, createdUser.id);
  assert.equal(credentials.email, 'auth-lookup@example.com');
  assert.equal(credentials.password_hash, TEST_PASSWORD_HASH);

  const safeUser = await findUserByEmail('auth-lookup@example.com');

  assert.equal(Object.hasOwn(safeUser, 'password_hash'), false);
});

test('authentication lookup returns null for an unknown email', async () => {
  const credentials = await findUserCredentialsByEmail(
    'unknown@example.com',
  );

  assert.equal(credentials, null);
});


test('authenticates a registered user and returns only safe user fields', async () => {
  await registerUser({
    name: 'Login Test User',
    email: 'login@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const user = await authenticateUser({
    email: ' LOGIN@EXAMPLE.COM ',
    password: REGISTRATION_PASSWORD,
  });

  assert.equal(user.name, 'Login Test User');
  assert.equal(user.email, 'login@example.com');

  assert.deepEqual(
    Object.keys(user).sort(),
    ['created_at', 'email', 'id', 'name'],
  );

  assert.equal(Object.hasOwn(user, 'password'), false);
  assert.equal(Object.hasOwn(user, 'password_hash'), false);
});

test('unknown email and incorrect password produce identical authentication errors', async () => {
  await registerUser({
    name: 'Invalid Login Test',
    email: 'invalid-login@example.com',
    password: REGISTRATION_PASSWORD,
  });

  let unknownEmailError;
  let wrongPasswordError;

  try {
    await authenticateUser({
      email: 'unknown-login@example.com',
      password: REGISTRATION_PASSWORD,
    });
  } catch (error) {
    unknownEmailError = error;
  }

  try {
    await authenticateUser({
      email: 'invalid-login@example.com',
      password: 'a-different-incorrect-password',
    });
  } catch (error) {
    wrongPasswordError = error;
  }

  assert.ok(unknownEmailError instanceof AuthenticationError);
  assert.ok(wrongPasswordError instanceof AuthenticationError);

  assert.equal(unknownEmailError.code, 'INVALID_CREDENTIALS');
  assert.equal(wrongPasswordError.code, 'INVALID_CREDENTIALS');

  assert.equal(unknownEmailError.message, 'Email or password is incorrect.');
  assert.equal(wrongPasswordError.message, 'Email or password is incorrect.');
});


test('HTTP login creates a persistent session and logout invalidates it', async () => {
  await registerUser({
    name: 'Session Lifecycle User',
    email: 'session-lifecycle@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const login = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'SESSION-LIFECYCLE@example.com',
      password: REGISTRATION_PASSWORD,
    },
  });

  assert.equal(login.status, 200);
  assert.ok(login.cookie);
  assert.match(login.setCookie, /HttpOnly/i);
  assert.match(login.setCookie, /SameSite=Lax/i);
  assert.match(login.setCookie, /Path=\//i);
  assert.doesNotMatch(login.setCookie, /;\s*Secure/i);

  assert.deepEqual(
    Object.keys(login.body.data).sort(),
    ['csrf_token', 'user'],
  );

  assert.equal(login.body.data.user.email, 'session-lifecycle@example.com');
  assert.match(login.body.data.csrf_token, /^[a-f0-9]{64}$/);

  const sessionId = sessionIdFromCookie(login.cookie);

  const storedSession = await pool.query(
    'SELECT sid FROM public.user_sessions WHERE sid = $1',
    [sessionId],
  );

  assert.equal(storedSession.rowCount, 1);

  // Use a separate HTTP server instance to prove that the session
  // can be loaded from PostgreSQL rather than application memory.
  const currentSession = await requestApi('/api/v1/auth/session', {
    cookie: login.cookie,
  });

  assert.equal(currentSession.status, 200);
  assert.equal(
    currentSession.body.data.user.email,
    'session-lifecycle@example.com',
  );
  assert.equal(
    currentSession.body.data.csrf_token,
    login.body.data.csrf_token,
  );

  // Missing or incorrect CSRF tokens must not log the user out.
  const missingCsrf = await requestApi('/api/v1/auth/logout', {
    method: 'POST',
    cookie: login.cookie,
    body: {},
  });

  assert.equal(missingCsrf.status, 403);
  assert.equal(missingCsrf.body.error.code, 'CSRF_TOKEN_INVALID');

  const incorrectCsrf = await requestApi('/api/v1/auth/logout', {
    method: 'POST',
    cookie: login.cookie,
    headers: {
      'x-csrf-token': 'f'.repeat(64),
    },
    body: {},
  });

  assert.equal(incorrectCsrf.status, 403);

  // A correct token allows the server-side session to be destroyed.
  const logout = await requestApi('/api/v1/auth/logout', {
    method: 'POST',
    cookie: login.cookie,
    headers: {
      'x-csrf-token': login.body.data.csrf_token,
    },
    body: {},
  });

  assert.equal(logout.status, 200);
  assert.equal(logout.body.data.status, 'logged_out');

  const deletedSession = await pool.query(
    'SELECT sid FROM public.user_sessions WHERE sid = $1',
    [sessionId],
  );

  assert.equal(deletedSession.rowCount, 0);

  // The old cookie cannot establish another authenticated session.
  const reuseAttempt = await requestApi('/api/v1/auth/session', {
    cookie: login.cookie,
  });

  assert.equal(reuseAttempt.status, 401);
  assert.equal(reuseAttempt.body.error.code, 'UNAUTHENTICATED');
});

test('HTTP login returns identical unauthorized responses for unknown emails and wrong passwords', async () => {
  await registerUser({
    name: 'Generic Error User',
    email: 'generic-error@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const unknownEmail = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'unknown-account@example.com',
      password: REGISTRATION_PASSWORD,
    },
  });

  const wrongPassword = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'generic-error@example.com',
      password: 'incorrect-password-value',
    },
  });

  assert.equal(unknownEmail.status, 401);
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(unknownEmail.body, wrongPassword.body);

  const invalidRequest = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'not-an-email',
      password: '',
    },
  });

  assert.equal(invalidRequest.status, 400);
  assert.equal(invalidRequest.body.error.code, 'VALIDATION_ERROR');
});

test('authenticated sessions are rejected and deleted after absolute expiration', async () => {
  await registerUser({
    name: 'Expired Session User',
    email: 'expired-session@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const login = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'expired-session@example.com',
      password: REGISTRATION_PASSWORD,
    },
  });

  assert.equal(login.status, 200);

  const sessionId = sessionIdFromCookie(login.cookie);

  // Simulate an absolute expiration without waiting eight hours.
  const expiredSession = await pool.query(
    `
      UPDATE public.user_sessions
      SET sess = jsonb_set(
        sess::jsonb,
        '{absoluteExpiresAt}',
        to_jsonb($1::bigint),
        true
      )::json
      WHERE sid = $2
    `,
    [Date.now() - 1000, sessionId],
  );

  assert.equal(expiredSession.rowCount, 1);

  const result = await requestApi('/api/v1/auth/session', {
    cookie: login.cookie,
  });

  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, 'UNAUTHENTICATED');

  const storedSession = await pool.query(
    'SELECT sid FROM public.user_sessions WHERE sid = $1',
    [sessionId],
  );

  assert.equal(storedSession.rowCount, 0);
});


test('expired idle sessions are rejected by the API', async () => {
  await registerUser({
    name: 'Idle Expiration User',
    email: 'idle-expiration@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const login = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: 'idle-expiration@example.com',
      password: REGISTRATION_PASSWORD,
    },
  });

  assert.equal(login.status, 200);

  const sessionId = sessionIdFromCookie(login.cookie);

  const expired = await pool.query(
    `UPDATE public.user_sessions
     SET expire = NOW() - INTERVAL '1 second'
     WHERE sid = $1`,
    [sessionId],
  );

  assert.equal(expired.rowCount, 1);

  const result = await requestApi('/api/v1/auth/session', {
    cookie: login.cookie,
  });

  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, 'UNAUTHENTICATED');
});

// ==========================================
// ISSUE #14: CURRENT USER PROFILE API TESTS
// ==========================================

async function createProfileSession({ name, email }) {
  const user = await registerUser({
    name,
    email,
    password: REGISTRATION_PASSWORD,
  });

  const login = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email,
      password: REGISTRATION_PASSWORD,
    },
  });

  assert.equal(login.status, 200, 'Test user should be able to log in.');
  assert.ok(login.cookie, 'Login should establish a session cookie.');

  return { user, login };
}

test('HTTP profile returns the authenticated user with only public profile fields', async () => {
  const { user, login } = await createProfileSession({
    name: 'Profile Test User',
    email: 'profile-test@example.com',
  });

  const result = await requestApi('/api/v1/users/me', {
    cookie: login.cookie,
  });

  assert.equal(result.status, 200);

  assert.deepEqual(Object.keys(result.body), ['data']);
  assert.deepEqual(Object.keys(result.body.data), ['user']);

  const profile = result.body.data.user;

  assert.deepEqual(
    Object.keys(profile).sort(),
    ['created_at', 'email', 'id', 'name', 'updated_at'],
  );

  assert.equal(profile.id, user.id);
  assert.equal(profile.name, user.name);
  assert.equal(profile.email, user.email);

  assert.ok(!Number.isNaN(Date.parse(profile.created_at)));
  assert.ok(!Number.isNaN(Date.parse(profile.updated_at)));

  assert.equal(Object.hasOwn(profile, 'password'), false);
  assert.equal(Object.hasOwn(profile, 'password_hash'), false);
  assert.equal(Object.hasOwn(profile, 'passwordHash'), false);
});

test('HTTP profile rejects requests without an authenticated session', async () => {
  const result = await requestApi('/api/v1/users/me');

  assert.equal(result.status, 401);

  assert.deepEqual(result.body, {
    error: {
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.',
    },
  });
});

test('HTTP profile cannot be switched to another user with a client-supplied ID', async () => {
  const firstUser = await createProfileSession({
    name: 'First Profile User',
    email: 'first-profile@example.com',
  });

  const secondUser = await registerUser({
    name: 'Second Profile User',
    email: 'second-profile@example.com',
    password: REGISTRATION_PASSWORD,
  });

  const result = await requestApi(
    `/api/v1/users/me?id=${encodeURIComponent(secondUser.id)}`,
    {
      cookie: firstUser.login.cookie,
    },
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.data.user.id, firstUser.user.id);
  assert.notEqual(result.body.data.user.id, secondUser.id);
  assert.equal(result.body.data.user.email, firstUser.user.email);
});

test('HTTP profile rejects and destroys a session whose user record no longer exists', async () => {
  const { login } = await createProfileSession({
    name: 'Missing Profile User',
    email: 'missing-profile@example.com',
  });

  const sessionId = sessionIdFromCookie(login.cookie);

  // Use a valid UUID that does not belong to an existing user.
  // This simulates a stale session without depending on foreign-key behavior.
  const missingUserId = '00000000-0000-4000-8000-000000000000';

  const updatedSession = await pool.query(
    `
      UPDATE public.user_sessions
      SET sess = jsonb_set(
        sess::jsonb,
        '{userId}',
        to_jsonb($1::text),
        true
      )::json
      WHERE sid = $2
    `,
    [missingUserId, sessionId],
  );

  assert.equal(updatedSession.rowCount, 1);

  const result = await requestApi('/api/v1/users/me', {
    cookie: login.cookie,
  });

  assert.equal(result.status, 401);

  assert.deepEqual(result.body, {
    error: {
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.',
    },
  });

  const storedSession = await pool.query(
    'SELECT sid FROM public.user_sessions WHERE sid = $1',
    [sessionId],
  );

  assert.equal(storedSession.rowCount, 0);
});

test('HTTP profile returns a generic 500 response when the user database lookup fails', async () => {
  const { login } = await createProfileSession({
    name: 'Database Failure User',
    email: 'database-failure-profile@example.com',
  });

  const originalQuery = pool.query;

  // Fail only the users-table lookup. Session-store database queries
  // must continue to work so this exercises the authentication lookup.
  pool.query = async (...args) => {
    const statement = typeof args[0] === 'string'
      ? args[0]
      : args[0]?.text ?? '';

    if (/FROM\s+public\.users/i.test(statement)) {
      throw new Error('sensitive database details');
    }

    return originalQuery.apply(pool, args);
  };

  try {
    const result = await requestApi('/api/v1/users/me', {
      cookie: login.cookie,
    });

    assert.equal(result.status, 500);

    assert.deepEqual(result.body, {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
      },
    });

    assert.equal(
      JSON.stringify(result.body).includes('sensitive database details'),
      false,
    );
  } finally {
    pool.query = originalQuery;
  }
});
