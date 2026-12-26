import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Authenticated session restoration', () => {
  test('restores the authenticated user after a full browser refresh', async ({
    page,
    testAccounts,
  }) => {
    const account = await testAccounts.create({
      name: 'Session Restoration User',
    });

    await page.goto('/login');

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

    const loginBody = await loginResponse.json();
    const csrfToken = loginBody.data.csrf_token;

    expect(loginBody.data.user).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });

    expect(csrfToken).toMatch(/^[a-f0-9]{64}$/i);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole('heading', { name: 'Resto Pro Dashboard' }),
    ).toBeVisible();

    expect(await testAccounts.sessionCount(account.id)).toBe(1);

    // A full reload creates a fresh frontend authentication store.
    // The router must restore it from the persistent server session.
    const sessionResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/auth/session' &&
        response.request().method() === 'GET'
      );
    });

    await page.reload();

    const sessionResponse = await sessionResponsePromise;

    expect(sessionResponse.status()).toBe(200);

    const sessionBody = await sessionResponse.json();

    expect(sessionBody.data.user).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });

    expect(sessionBody.data.csrf_token).toBe(csrfToken);

    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(
      page.getByRole('heading', { name: 'Resto Pro Dashboard' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="current-user"]'),
    ).toHaveText(account.name);

    // The same persisted session must still belong to the user.
    expect(await testAccounts.sessionCount(account.id)).toBe(1);
  });
});