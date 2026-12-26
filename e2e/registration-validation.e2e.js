import { test, expect } from '@playwright/test';

test.describe('Registration validation', () => {
  test('rejects invalid form data before sending a registration request', async ({
    page,
  }) => {
    let registrationRequests = 0;

    page.on('request', (request) => {
      const url = new URL(request.url());

      if (
        url.pathname === '/api/v1/auth/register' &&
        request.method() === 'POST'
      ) {
        registrationRequests += 1;
      }
    });

    await page.goto('/signup');

    await page.getByLabel('Name').fill('Validation Test User');
    await page.getByLabel('Email').fill('e2e-validation@example.test');

    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByLabel('Confirm Password', { exact: true }).fill('different');

    await page.getByRole('button', { name: 'Create Account' }).click();

    const alert = page.getByRole('alert');

    await expect(alert).toContainText(
      'Password must contain at least 15 characters.',
    );

    await expect(alert).toContainText('Passwords do not match.');

    expect(registrationRequests).toBe(0);

    await expect(page).toHaveURL(/\/signup$/);
  });

  test('backend rejects invalid registration data independently of the frontend', async ({
    request,
  }) => {
    const response = await request.post(
      '/api/v1/auth/register',
      {
        data: {
          name: '',
          email: 'not-an-email',
          password: 'short',
        },
      },
    );

    expect(response.status()).toBe(400);

    const body = await response.json();

    expect(body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The registration details are invalid.',
      },
    });
  });
});