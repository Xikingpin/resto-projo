import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant loading, empty and error states', () => {
  test('shows listing loading and error states, retries successfully and displays the empty state', async ({
    page,
    restaurantOwner,
  }) => {
    let requestCount = 0;
    let releaseFirstRequest;

    const firstRequestGate = new Promise((resolve) => {
      releaseFirstRequest = resolve;
    });

    let notifyFirstRequestStarted;

    const firstRequestStarted = new Promise((resolve) => {
      notifyFirstRequestStarted = resolve;
    });

    await page.route(
      (url) => url.pathname === '/api/v1/restaurants',
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }

        requestCount += 1;

        if (requestCount === 1) {
          notifyFirstRequestStarted();
          await firstRequestGate;

          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Private database diagnostic',
              },
            }),
          });

          return;
        }

        await route.continue();
      },
    );

    await page.goto('/restaurants');

    expect(restaurantOwner.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    const sessionResponse = await page.context().request.get(
      '/api/v1/auth/session',
    );
    expect(sessionResponse.status()).toBe(200);

    await firstRequestStarted;

    // The pending request must produce a visible loading state.
    await expect(
      page.locator('[data-test="restaurants-loading"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="create-restaurant-button"]'),
    ).toBeDisabled();

    // Release the controlled failure.
    releaseFirstRequest();

    await expect(
      page.locator('[data-test="restaurants-error"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurants-error"]'),
    ).toContainText(
      'Your restaurants could not be loaded right now. Please try again.',
    );

    await expect(
      page.locator('[data-test="restaurants-error"]'),
    ).not.toContainText('Private database diagnostic');

    await expect(
      page.locator('[data-test="retry-restaurants-button"]'),
    ).toBeEnabled();

    // Retry reaches the real E2E backend.
    await page.locator('[data-test="retry-restaurants-button"]').click();

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurants-loading"]'),
    ).toHaveCount(0);

    await expect(
      page.locator('[data-test="restaurants-error"]'),
    ).toHaveCount(0);

    await expect(
      page.locator('[data-test="restaurant-card"]'),
    ).toHaveCount(0);

    expect(requestCount).toBe(2);

    await expect(
      page.getByText('No restaurants yet'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="create-restaurant-button"]'),
    ).toBeEnabled();
  });

  test('shows restaurant details loading and error states, retries and recovers successfully', async ({
    page,
    restaurantOwner,
  }) => {
    const restaurantName = 'E2E Restaurant Details State';

    await page.goto('/restaurants');

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    // Create a real restaurant through the browser.
    await page.locator('[data-test="restaurant-name-input"]').fill(
      restaurantName,
    );

    const creationResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/restaurants' &&
        response.request().method() === 'POST'
      );
    });

    await page.locator('[data-test="create-restaurant-button"]').click();

    const creationResponse = await creationResponsePromise;

    expect(creationResponse.status()).toBe(201);

    const creationBody = await creationResponse.json();
    const restaurantId = creationBody.data.restaurant.id;

    expect(restaurantId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    let detailsRequestCount = 0;
    let releaseDetailsRequest;

    const detailsRequestGate = new Promise((resolve) => {
      releaseDetailsRequest = resolve;
    });

    let notifyDetailsRequestStarted;

    const detailsRequestStarted = new Promise((resolve) => {
      notifyDetailsRequestStarted = resolve;
    });

    await page.route(
      (url) => url.pathname === `/api/v1/restaurants/${restaurantId}`,
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }

        detailsRequestCount += 1;

        if (detailsRequestCount === 1) {
          notifyDetailsRequestStarted();
          await detailsRequestGate;

          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Private restaurant database diagnostic',
              },
            }),
          });

          return;
        }

        await route.continue();
      },
    );

    const restaurantCard = page.locator('[data-test="restaurant-card"]');

    await expect(restaurantCard).toHaveCount(1);

    // Open details while the first request is held.
    await restaurantCard.locator(
      '[data-test="restaurant-details-link"]',
    ).click();

    await detailsRequestStarted;

    await expect(
      page.locator('[data-test="restaurant-details-loading"]'),
    ).toBeVisible();

    releaseDetailsRequest();

    await expect(
      page.locator('[data-test="restaurant-details-error"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-details-error"]'),
    ).toContainText(
      'The restaurant details could not be loaded right now. Please try again.',
    );

    await expect(
      page.locator('[data-test="restaurant-details-error"]'),
    ).not.toContainText('Private restaurant database diagnostic');

    await expect(
      page.locator('[data-test="retry-restaurant-details"]'),
    ).toBeEnabled();

    // Retry uses the real backend and restores the details state.
    await page.locator('[data-test="retry-restaurant-details"]').click();

    await expect(
      page.locator('[data-test="restaurant-details-content"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-details-loading"]'),
    ).toHaveCount(0);

    await expect(
      page.locator('[data-test="restaurant-details-error"]'),
    ).toHaveCount(0);

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(restaurantName);

    expect(detailsRequestCount).toBe(2);

    expect(restaurantOwner.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});