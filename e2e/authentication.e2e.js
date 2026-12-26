import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('User authentication journeys', () => {
  test('registers a new account through the browser and verifies persistence', async ({
    page,
    testAccounts,
  }) => {
    const name = 'Browser Registration User';
    const email = `e2e-auth-${randomUUID()}@example.test`;
    const password = 'Browser-E2E-Password-2026!';

    // Register the email with the fixture before browser submission.
    // Teardown can recover the user even if response handling fails.
    testAccounts.trackEmail(email);

    await page.goto('/signup');

    await expect(
      page.getByRole('heading', { name: 'Sign Up' }),
    ).toBeVisible();

    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm Password', { exact: true }).fill(password);

    const registrationResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/auth/register' &&
        response.request().method() === 'POST'
      );
    });

    await page.getByRole('button', { name: 'Create Account' }).click();

    const registrationResponse = await registrationResponsePromise;

    expect(registrationResponse.status()).toBe(201);

    const responseBody = await registrationResponse.json();

    expect(responseBody.data).toMatchObject({
      name,
      email,
    });

    expect(responseBody.data.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    // Track the account as soon as the backend confirms creation.
    // Fixture teardown will remove it even if a later assertion fails.
    const userId = await testAccounts.trackByEmail(email);

    expect(userId).toBe(responseBody.data.id);

    await expect(
      page.getByRole('status'),
    ).toHaveText('Account created successfully! You can now sign in.');

    await expect(page).toHaveURL(/\/signup$/);

    const storedUser = await testAccounts.findById(userId);

    expect(storedUser).toMatchObject({
      id: userId,
      name,
      email,
    });

    // Registration creates an account, but does not establish a session.
    expect(await testAccounts.sessionCount(userId)).toBe(0);
  });
});