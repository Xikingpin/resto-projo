import { expect } from '@playwright/test';
import { test } from './fixtures/test-fixtures.js';

test(
  'creates, authenticates and cleans a disposable E2E user',
  async ({ disposableUser }) => {
    expect(disposableUser.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(disposableUser.name).toBe('E2E Test User');
    expect(disposableUser.email).toMatch(/^e2e-.*@example\.test$/);
    expect(disposableUser.authenticated).toBe(true);
    expect(disposableUser.csrfToken).toMatch(/^[a-f0-9]{64}$/i);
  },
);