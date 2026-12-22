import test from 'node:test';
import assert from 'node:assert/strict';
import { registrationSchema, loginSchema } from '../src/modules/auth/auth.schemas.js';

const validRegistration = {
  name: 'Henry Saya',
  email: 'henry@example.com',
  password: 'a-long-passphrase-123',
};

test('accepts valid registration data', () => {
  const result = registrationSchema.safeParse(validRegistration);

  assert.equal(result.success, true);
  assert.deepEqual(result.data, validRegistration);
});

test('trims the name and normalizes email spaces and case', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    name: '  Henry Saya  ',
    email: '  HENRY@EXAMPLE.COM  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.name, 'Henry Saya');
  assert.equal(result.data.email, 'henry@example.com');
});

test('rejects missing required fields', () => {
  const result = registrationSchema.safeParse({});

  assert.equal(result.success, false);
});

test('rejects malformed email addresses', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    email: 'not-an-email',
  });

  assert.equal(result.success, false);
});

test('rejects tabs and newlines around email addresses', () => {
  for (const email of [
    '\thenry@example.com',
    'henry@example.com\n',
  ]) {
    const result = registrationSchema.safeParse({
      ...validRegistration,
      email,
    });

    assert.equal(result.success, false);
  }
});

test('rejects whitespace inside email addresses', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    email: 'henry @example.com',
  });

  assert.equal(result.success, false);
});

test('rejects passwords shorter than 15 Unicode code points', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: '12345678901234',
  });

  assert.equal(result.success, false);
});

test('accepts passwords containing exactly 15 characters', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: '123456789012345',
  });

  assert.equal(result.success, true);
});

test('accepts passwords containing spaces and Unicode', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: 'correct horse 🐎 battery',
  });

  assert.equal(result.success, true);
});

test('counts Unicode code points rather than UTF-16 code units', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: '😀'.repeat(15),
  });

  assert.equal(result.success, true);
});

test('accepts a password containing exactly 128 Unicode code points', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: '😀'.repeat(128),
  });

  assert.equal(result.success, true);
});

test('rejects passwords exceeding 128 Unicode code points', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    password: '😀'.repeat(129),
  });

  assert.equal(result.success, false);
});

test('rejects unknown request fields such as password confirmation', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    confirmPassword: validRegistration.password,
  });

  assert.equal(result.success, false);
});

test('rejects an empty name', () => {
  const result = registrationSchema.safeParse({
    ...validRegistration,
    name: '   ',
  });

  assert.equal(result.success, false);
});


const validLogin = {
  email: 'henry@example.com',
  password: 'correct horse battery staple 123',
};

test('accepts valid login data', () => {
  const result = loginSchema.safeParse(validLogin);

  assert.equal(result.success, true);
  assert.deepEqual(result.data, validLogin);
});

test('normalizes email during login validation', () => {
  const result = loginSchema.safeParse({
    ...validLogin,
    email: '  HENRY@EXAMPLE.COM  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.email, 'henry@example.com');
});

test('allows an existing password shorter than the registration minimum', () => {
  const result = loginSchema.safeParse({
    email: 'henry@example.com',
    password: 'short-existing',
  });

  assert.equal(result.success, true);
});

test('rejects empty and oversized login passwords', () => {
  for (const password of ['', 'x'.repeat(129)]) {
    const result = loginSchema.safeParse({
      ...validLogin,
      password,
    });

    assert.equal(result.success, false);
  }
});

test('rejects unknown login request fields', () => {
  const result = loginSchema.safeParse({
    ...validLogin,
    rememberMe: true,
  });

  assert.equal(result.success, false);
});
