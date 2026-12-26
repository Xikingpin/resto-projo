import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Invalid login credentials', () => {
  test('returns the same authentication error for unknown emails and incorrect passwords', async ({
    page,
    testAccounts,
  }) => {
    const account = await testAccounts.create({
      name: 'Invalid Login Test User',
    });

    const attempts = [
      {
        email: account.email,
        password: 'Definitely-Wrong-Password-2026!',
      },
      {
        email: `unknown-${randomUUID()}@example.test`,
        password: 'Some-Unknown-Password-2026!',
      },
    ];

    const responses = [];

    await page.goto('/login');

    for (const attempt of attempts) {
      await page.getByLabel('Email').fill(attempt.email);
      await page.getByLabel('Password', { exact: true }).fill(attempt.password);

      const responsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());

        return (
          url.pathname === '/api/v1/auth/login' &&
          response.request().method() === 'POST'
        );
      });

      await page.getByRole('button', { name: 'Sign In' }).click();

      const response = await responsePromise;

      expect(response.status()).toBe(401);

      const body = await response.json();

      expect(body).toMatchObject({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
        },
      });

      responses.push(body);

      await expect(page.getByRole('alert')).toHaveText(
        'Email or password is incorrect.',
      );

      await expect(page).toHaveURL(/\/login$/);
    }

    // Both credential failures must have the same public response.
    expect(responses[0]).toEqual(responses[1]);

    // Neither failed attempt may create an authenticated session.
    expect(await testAccounts.sessionCount(account.id)).toBe(0);

    // The original account must remain available after failed login.
    const storedUser = await testAccounts.findById(account.id);

    expect(storedUser).toMatchObject({
      id: account.id,
      email: account.email,
    });
  });
});