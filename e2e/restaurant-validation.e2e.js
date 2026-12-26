import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant input validation', () => {
  test('rejects blank creation and editing names in the browser and backend', async ({
    page,
    restaurantOwner,
    restaurantData,
  }) => {
    const originalName = 'E2E Restaurant Validation Baseline';

    await page.goto('/restaurants');

    await expect(
      page.getByRole('heading', { name: 'Your restaurants' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    // Browser validation must reject whitespace-only creation locally.
    const creationRequests = [];

    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        new URL(request.url()).pathname === '/api/v1/restaurants'
      ) {
        creationRequests.push(request);
      }
    });

    const createInput = page.locator('[data-test="restaurant-name-input"]');

    await createInput.fill('   ');
    await page.locator('[data-test="create-restaurant-button"]').click();

    await expect(
      page.locator('[data-test="restaurant-name-error"]'),
    ).toHaveText('Enter a restaurant name.');

    await expect(createInput).toHaveAttribute('aria-invalid', 'true');

    expect(creationRequests).toHaveLength(0);

    // Get the CSRF token from the authenticated browser session.
    const sessionResponse = await page.context().request.get(
      '/api/v1/auth/session',
    );

    expect(sessionResponse.status()).toBe(200);

    const sessionBody = await sessionResponse.json();
    const csrfToken = sessionBody.data.csrf_token;

    expect(sessionBody.data.user.id).toBe(restaurantOwner.id);
    expect(csrfToken).toMatch(/^[a-f0-9]{64}$/i);

    // The backend independently rejects invalid creation payloads.
    const invalidCreateResponse = await page.context().request.post(
      '/api/v1/restaurants',
      {
        data: {
          name: '   ',
        },
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    );

    expect(invalidCreateResponse.status()).toBe(400);

    const invalidCreateBody = await invalidCreateResponse.json();

    expect(invalidCreateBody).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The restaurant details are invalid.',
      },
    });

    // Create a valid restaurant for the editing validation journey.
    await createInput.fill(originalName);

    const validCreationResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/restaurants' &&
        response.request().method() === 'POST'
      );
    });

    await page.locator('[data-test="create-restaurant-button"]').click();

    const validCreationResponse = await validCreationResponsePromise;

    expect(validCreationResponse.status()).toBe(201);

    const creationBody = await validCreationResponse.json();
    const restaurantId = creationBody.data.restaurant.id;

    const restaurantCard = page.locator('[data-test="restaurant-card"]');

    await expect(restaurantCard).toHaveCount(1);

    await restaurantCard.locator(
      '[data-test="restaurant-details-link"]',
    ).click();

    await expect(
      page.locator('[data-test="restaurant-details-content"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(originalName);

    // Browser editing validation must reject a whitespace-only name
    // without sending a PATCH request.
    await page.locator('[data-test="open-restaurant-edit"]').click();

    const editInput = page.locator('[data-test="restaurant-name-input"]');

    await expect(editInput).toBeVisible();

    const updateRequests = [];

    page.on('request', (request) => {
      const url = new URL(request.url());

      if (
        request.method() === 'PATCH' &&
        url.pathname === `/api/v1/restaurants/${restaurantId}`
      ) {
        updateRequests.push(request);
      }
    });

    await editInput.fill('   ');
    await page.locator('[data-test="save-restaurant-name"]').click();

    await expect(
      page.locator('[data-test="restaurant-name-error"]'),
    ).toHaveText('Enter a restaurant name.');

    await expect(editInput).toHaveAttribute('aria-invalid', 'true');

    expect(updateRequests).toHaveLength(0);

    // The backend must independently reject an invalid update payload.
    const invalidUpdateResponse = await page.context().request.patch(
      `/api/v1/restaurants/${restaurantId}`,
      {
        data: {
          name: '   ',
        },
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    );

    expect(invalidUpdateResponse.status()).toBe(400);

    const invalidUpdateBody = await invalidUpdateResponse.json();

    expect(invalidUpdateBody).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The restaurant details are invalid.',
      },
    });

    // Invalid submissions must never change stored restaurant data.
    const storedRestaurant = await restaurantData.findById(restaurantId);

    expect(storedRestaurant).toMatchObject({
      id: restaurantId,
      name: originalName,
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    const ownerMembership = await restaurantData.findMembership(
      restaurantId,
      restaurantOwner.id,
    );

    expect(ownerMembership).toMatchObject({
      role: 'owner',
      status: 'active',
    });
  });
});