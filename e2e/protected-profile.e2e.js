import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Protected routes and authenticated profile', () => {
  test('redirects unauthenticated visitors and rejects unauthenticated profile API access', async ({
    page,
    request,
  }) => {
    await page.goto('/profile');

    await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('redirect') === '/profile');

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();

    const profileResponse = await request.get('/api/v1/users/me');

    expect(profileResponse.status()).toBe(401);

    const body = await profileResponse.json();

    expect(body).toMatchObject({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.',
      },
    });
  });

  test('returns an authenticated user to the requested profile and displays their own data', async ({
    page,
    testAccounts,
  }) => {
    const account = await testAccounts.create({
      name: 'Authenticated Profile User',
    });

    await page.goto('/profile');

    await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('redirect') === '/profile');

    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);

    const profileResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/users/me' &&
        response.request().method() === 'GET'
      );
    });

    await page.getByRole('button', { name: 'Sign In' }).click();

    const profileResponse = await profileResponsePromise;

    expect(profileResponse.status()).toBe(200);

    const responseBody = await profileResponse.json();

    expect(responseBody.data.user).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });

    await expect(page).toHaveURL(/\/profile$/);

    await expect(
      page.getByRole('heading', { name: 'Your profile' }),
    ).toBeVisible();

    await expect(page.locator('[data-test="profile-success"]')).toBeVisible();
    await expect(page.locator('[data-test="profile-id"]')).toHaveText(account.id);
    await expect(page.locator('[data-test="profile-name"]')).toHaveText(account.name);
    await expect(page.locator('[data-test="profile-email"]')).toHaveText(account.email);

    await expect(
      page.locator('[data-test="current-user"]'),
    ).toHaveText(account.name);

    expect(await testAccounts.sessionCount(account.id)).toBe(1);
  });
});