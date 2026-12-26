import { expect } from '@playwright/test';

import { test } from './fixtures/auth-fixtures.js';

test.describe('Duplicate account registration', () => {
  test('rejects an existing email and displays a useful browser error', async ({
    page,
    testAccounts,
  }) => {
    const existingAccount = await testAccounts.create({
      name: 'Existing Registration User',
    });

    await page.goto('/signup');

    await page.getByLabel('Name').fill('Duplicate Registration Attempt');
    await page.getByLabel('Email').fill(existingAccount.email);
    await page.getByLabel('Password', { exact: true }).fill(existingAccount.password);
    await page.getByLabel('Confirm Password', { exact: true }).fill(existingAccount.password);

    const registrationResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/auth/register' &&
        response.request().method() === 'POST'
      );
    });

    await page.getByRole('button', { name: 'Create Account' }).click();

    const registrationResponse = await registrationResponsePromise;

    expect(registrationResponse.status()).toBe(409);

    const responseBody = await registrationResponse.json();

    expect(responseBody).toMatchObject({
      error: {
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email address already exists.',
      },
    });

    await expect(page.getByRole('alert')).toHaveText(
      'An account with this email already exists. Try signing in.',
    );

    await expect(page).toHaveURL(/\/signup$/);

    // The original account must remain intact.
    const storedUser = await testAccounts.findById(existingAccount.id);

    expect(storedUser).toMatchObject({
      id: existingAccount.id,
      name: existingAccount.name,
      email: existingAccount.email,
    });

    // Neither registration attempt should authenticate the browser.
    expect(await testAccounts.sessionCount(existingAccount.id)).toBe(0);
  });
});