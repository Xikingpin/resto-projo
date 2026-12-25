import { test, expect } from '@playwright/test';

test.describe('Resto Pro application smoke tests', () => {
  test('redirects unauthenticated visitors from protected routes to sign-in', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();
  });

  test('renders the sign-in form with accessible controls', async ({ page }) => {
    await page.goto('/login');

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();

    await expect(
      page.getByRole('textbox', { name: 'Email' }),
    ).toBeVisible();

    await expect(
      page.getByLabel('Password', { exact: true }),
    ).toBeVisible();

    await expect(
      page.getByRole('button', { name: 'Sign In' }),
    ).toBeVisible();

    await expect(
      page.getByRole('link', { name: 'Create an account' }),
    ).toBeVisible();
  });

  test('navigates between sign-in and account creation', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('link', {
      name: 'Create an account',
    }).click();

    await expect(page).toHaveURL(/\/signup$/);

    await expect(
      page.getByRole('heading', { name: 'Sign Up' }),
    ).toBeVisible();

    await expect(page.getByLabel('Name')).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Confirm Password', { exact: true })).toBeVisible();

    await expect(
      page.getByRole('button', { name: 'Create Account' }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/login$/);

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();
  });
});