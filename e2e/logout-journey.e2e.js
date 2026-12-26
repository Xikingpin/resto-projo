import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Logout journey', () => {
  test('destroys the server session and prevents further authenticated access', async ({
    page,
    request,
    testAccounts,
  }) => {
    const account = await testAccounts.create({
      name: 'Logout Journey User',
    });

    // Sign in through the browser to establish a real session.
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

    expect(loginBody.data.user).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });

    expect(loginBody.data.csrf_token).toMatch(/^[a-f0-9]{64}$/i);

    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(
      page.locator('[data-test="current-user"]'),
    ).toHaveText(account.name);

    // Capture the browser-managed HttpOnly cookie so that we can
    // prove the old session identifier is rejected after logout.
    const cookiesBeforeLogout = await page.context().cookies(
      'http://127.0.0.1:5174',
    );

    const sessionCookie = cookiesBeforeLogout.find(
      (cookie) => cookie.name === 'resto.sid',
    );

    expect(sessionCookie).toBeDefined();

    if (!sessionCookie) {
      throw new Error('The expected session cookie was not created.');
    }

    expect(sessionCookie.httpOnly).toBe(true);

    const oldSessionCookieHeader =
      `${sessionCookie.name}=${sessionCookie.value}`;

    expect(await testAccounts.sessionCount(account.id)).toBe(1);

    // Logout must complete through the application API.
    const logoutResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/auth/logout' &&
        response.request().method() === 'POST'
      );
    });

    await page.locator('[data-test="logout"]').click();

    const logoutResponse = await logoutResponsePromise;

    expect(logoutResponse.status()).toBe(200);

    const logoutBody = await logoutResponse.json();

    expect(logoutBody).toMatchObject({
      data: {
        status: 'logged_out',
      },
    });

    // The browser should return to the login page with confirmation.
    await expect(page).toHaveURL((url) => (
      url.pathname === '/login' &&
      url.searchParams.get('loggedOut') === '1'
    ));

    await expect(
      page.getByRole('status'),
    ).toHaveText('You have signed out successfully.');

    // The response must clear the browser's session cookie.
    const cookiesAfterLogout = await page.context().cookies(
      'http://127.0.0.1:5174',
    );

    expect(
      cookiesAfterLogout.some((cookie) => cookie.name === 'resto.sid'),
    ).toBe(false);

    // The server-side session must no longer exist.
    expect(await testAccounts.sessionCount(account.id)).toBe(0);

    // Replaying the old cookie must not restore authentication.
    const staleSessionResponse = await request.get(
      '/api/v1/auth/session',
      {
        headers: {
          Cookie: oldSessionCookieHeader,
        },
      },
    );

    expect(staleSessionResponse.status()).toBe(401);

    const staleSessionBody = await staleSessionResponse.json();

    expect(staleSessionBody).toMatchObject({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.',
      },
    });

    // A browser visiting a protected route after logout must
    // be redirected to sign in again.
    await page.goto('/profile');

    await expect(page).toHaveURL((url) => (
      url.pathname === '/login' &&
      url.searchParams.get('redirect') === '/profile'
    ));

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();

    // Logging out must not delete the user's actual account.
    expect(await testAccounts.findById(account.id)).toMatchObject({
      id: account.id,
      name: account.name,
      email: account.email,
    });
  });
});