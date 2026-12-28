import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

import { findUserCredentialsByEmail } from './auth.repository.js';
import { createUser } from '../users/users.repository.js';
import { ApiError } from '../../errors/api-error.js';
import { runArgon2Operation } from './argon2-work-queue.js';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

// A one-time dummy hash lets unknown accounts receive a password
// verification operation too, reducing account-enumeration timing differences.
const DUMMY_PASSWORD_HASH_PROMISE = runArgon2Operation(
  () => argon2.hash(randomBytes(32), ARGON2_OPTIONS),
);

export class RegistrationError extends ApiError {
  constructor(code, message) {
    super(409, code, message);
    this.name = 'RegistrationError';
  }
}

export class AuthenticationError extends ApiError {
  constructor() {
    super(
      401,
      'INVALID_CREDENTIALS',
      'Email or password is incorrect.',
    );
    this.name = 'AuthenticationError';
  }
}

export async function registerUser({ name, email, password }) {
  const passwordHash = await runArgon2Operation(
    () => argon2.hash(password, ARGON2_OPTIONS),
  );

  try {
    return await createUser({
      name,
      email,
      passwordHash,
    });
  } catch (error) {
    if (
      error.code === '23505' &&
      error.constraint === 'users_email_unique'
    ) {
      throw new RegistrationError(
        'EMAIL_ALREADY_EXISTS',
        'An account with this email address already exists.',
      );
    }

    throw error;
  }
}

export async function authenticateUser({ email, password }) {
  const credentials = await findUserCredentialsByEmail(email);

  if (!credentials) {
    const dummyHash = await DUMMY_PASSWORD_HASH_PROMISE;

    await runArgon2Operation(
      () => argon2.verify(dummyHash, password),
    );

    throw new AuthenticationError();
  }

  const passwordMatches = await runArgon2Operation(
    () => argon2.verify(credentials.password_hash, password),
  );

  if (!passwordMatches) {
    throw new AuthenticationError();
  }

  // Explicitly return safe user fields. Never return password_hash.
  return {
    id: credentials.id,
    name: credentials.name,
    email: credentials.email,
    created_at: credentials.created_at,
  };
}
