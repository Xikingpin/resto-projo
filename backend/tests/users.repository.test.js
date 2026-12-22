import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { env } from '../src/config/env.js';
import pool from '../src/database/pool.js';

import {
  createUser,
  findUserById,
  findUserByEmail,
} from '../src/modules/users/users.repository.js';

// This is a format-only test fixture, NOT a real Argon2id hash.
// Password hashing will be implemented in the authentication layer.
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

// Each test starts with an empty users table.
// DELETE is used because the application role does not have TRUNCATE.
beforeEach(async () => {
  assert.equal(env.database.name, 'resto_projo_test');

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
