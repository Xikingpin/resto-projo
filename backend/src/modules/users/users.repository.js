import pool from '../../database/pool.js';

const USER_FIELDS = `
  id,
  name,
  email,
  created_at,
  updated_at
`;

function normalizeName(name) {
  if (typeof name !== 'string') {
    throw new TypeError('Name must be a string.');
  }

  const normalized = name.trim();

  if (!normalized) {
    throw new TypeError('Name is required.');
  }

  return normalized;
}

function normalizeEmail(email) {
  if (typeof email !== 'string') {
    throw new TypeError('Email must be a string.');
  }

  const normalized = email.replace(/^ +| +$/g, '').toLowerCase();

  if (!normalized) {
    throw new TypeError('Email is required.');
  }

  return normalized;
}

function validatePasswordHash(passwordHash) {
  if (
    typeof passwordHash !== 'string' ||
    !passwordHash.startsWith('$argon2id$')
  ) {
    throw new TypeError(
      'Password must be supplied as an Argon2id hash.',
    );
  }

  return passwordHash;
}

export async function createUser(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('User input must be an object.');
  }

  if ('password' in input) {
    throw new TypeError(
      'Plaintext passwords are not accepted by the user repository.',
    );
  }

  const name = normalizeName(input.name);
  const email = normalizeEmail(input.email);
  const passwordHash = validatePasswordHash(input.passwordHash);

  const query = `
    INSERT INTO public.users (name, email, password_hash)
    VALUES ($1, $2, $3)
    RETURNING ${USER_FIELDS}
  `;

  const { rows } = await pool.query(query, [
    name,
    email,
    passwordHash,
  ]);

  return rows[0];
}

export async function findUserById(id) {
  const query = `
    SELECT ${USER_FIELDS}
    FROM public.users
    WHERE id = $1
  `;

  const { rows } = await pool.query(query, [id]);

  return rows[0] ?? null;
}

export async function findUserByEmail(email) {
  const normalizedEmail = normalizeEmail(email);

  const query = `
    SELECT ${USER_FIELDS}
    FROM public.users
    WHERE email = $1
  `;

  const { rows } = await pool.query(query, [normalizedEmail]);

  return rows[0] ?? null;
}
