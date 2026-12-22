import pool from '../../database/pool.js';

// Authentication-only lookup. Never expose this result through an HTTP response.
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

export async function findUserCredentialsByEmail(email) {
  const query = `
    SELECT
      id,
      name,
      email,
      password_hash,
      created_at
    FROM public.users
    WHERE email = $1
  `;

  const { rows } = await pool.query(query, [
    normalizeEmail(email),
  ]);

  return rows[0] ?? null;
}
