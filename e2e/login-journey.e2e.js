import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Login journey', () => {
  test('authenticates a registered user and creates a persistent session', async ({
    page,
    testAccounts,
  }) => {
    const account = await testAccounts.create({
      name: 'Successful Login User',
    });

    await page.goto('/login');

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();

    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);

    const loginResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/auth/login' &&
        response.request().method() === 'POST'
      );
    });

    await page.getByRole('button', { name: 'Sign In' }).click();

    const loginResponse = await loginResponsePromise;

    expect(loginResponse.status()).toBe(200);

    const responseBody = await loginResponse.json();

    expect(responseBody.data.user).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });

    expect(responseBody.data.csrf_token).toMatch(/^[a-f0-9]{64}$/i);

    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(
      page.getByRole('heading', { name: 'Resto Pro Dashboard' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="current-user"]'),
    ).toHaveText(account.name);

    // Verify the authentication request created a persistent
    // server-side session for this exact user.
    expect(await testAccounts.sessionCount(account.id)).toBe(1);
  });
});