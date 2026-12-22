import argon2 from 'argon2';
import { createUser } from '../users/users.repository.js';

export class RegistrationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RegistrationError';
    this.code = code;
  }
}

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export async function registerUser({ name, email, password }) {
  const passwordHash = await argon2.hash(password, ARGON2_OPTIONS);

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
