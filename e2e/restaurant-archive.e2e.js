import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant archival lifecycle', () => {
  test('cancels archival without changing data, then confirms archival and retains history', async ({
    page,
    restaurantOwner,
    restaurantData,
  }) => {
    const restaurantName = 'E2E Restaurant Archive Journey';

    // Create a restaurant through the browser.
    await page.goto('/restaurants');

    await expect(
      page.getByRole('heading', { name: 'Your restaurants' }),
    ).toBeVisible();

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

    // Open the restaurant details.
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
    ).toHaveText(restaurantName);

    await expect(
      page.locator('[data-test="restaurant-status"]'),
    ).toHaveText('Active');

    // Record DELETE requests to prove cancellation does not mutate data.
    const deleteRequests = [];

    page.on('request', (request) => {
      if (
        request.method() === 'DELETE' &&
        new URL(request.url()).pathname ===
          `/api/v1/restaurants/${restaurantId}`
      ) {
        deleteRequests.push(request);
      }
    });

    // Open the accessible confirmation dialog.
    await page.locator('[data-test="open-archive-confirmation"]').click();

    const dialog = page.locator('[data-test="archive-confirmation-dialog"]');

    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('role', 'alertdialog');

    await expect(
      dialog.getByRole('heading', { name: 'Archive this restaurant?' }),
    ).toBeVisible();

    await expect(dialog).toContainText(restaurantName);
    await expect(dialog).toContainText(
      'Its historical records and membership records will be retained.',
    );

    // Cancel: no DELETE request should be sent.
    await dialog.locator('[data-test="cancel-restaurant-archive"]').click();

    await expect(dialog).toBeHidden();

    expect(deleteRequests).toHaveLength(0);

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(restaurantName);

    await expect(
      page.locator('[data-test="restaurant-status"]'),
    ).toHaveText('Active');

    const activeRestaurant = await restaurantData.findById(restaurantId);

    expect(activeRestaurant).toMatchObject({
      id: restaurantId,
      name: restaurantName,
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    const activeMembership = await restaurantData.findMembership(
      restaurantId,
      restaurantOwner.id,
    );

    expect(activeMembership).toMatchObject({
      restaurant_id: restaurantId,
      user_id: restaurantOwner.id,
      role: 'owner',
      status: 'active',
    });

    // Reopen the dialog and confirm archival.
    await page.locator('[data-test="open-archive-confirmation"]').click();

    await expect(dialog).toBeVisible();

    const archiveResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === `/api/v1/restaurants/${restaurantId}` &&
        response.request().method() === 'DELETE'
      );
    });

    await dialog.locator('[data-test="confirm-restaurant-archive"]').click();

    const archiveResponse = await archiveResponsePromise;

    expect(archiveResponse.status()).toBe(200);
    expect(deleteRequests).toHaveLength(1);

    const archiveBody = await archiveResponse.json();

    expect(archiveBody.data.restaurant).toMatchObject({
      id: restaurantId,
      name: restaurantName,
      status: 'archived',
      membership_role: 'owner',
    });

    // Successful archival redirects to the restaurant list.
    await expect(page).toHaveURL((url) => (
      url.pathname === '/restaurants'
    ));

    await expect(
      page.locator('[data-test="restaurant-archive-success"]'),
    ).toHaveText(
      'Restaurant archived successfully. It is no longer in your active restaurant list.',
    );

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-card"]'),
    ).toHaveCount(0);

    // Archival is logical, so the restaurant row must remain.
    const archivedRestaurant = await restaurantData.findById(restaurantId);

    expect(archivedRestaurant).toMatchObject({
      id: restaurantId,
      name: restaurantName,
      status: 'archived',
      created_by_user_id: restaurantOwner.id,
    });

    // Membership history must also remain intact.
    const archivedMembership = await restaurantData.findMembership(
      restaurantId,
      restaurantOwner.id,
    );

    expect(archivedMembership).toMatchObject({
      restaurant_id: restaurantId,
      user_id: restaurantOwner.id,
      role: 'owner',
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    // The archived restaurant must no longer be accessible through
    // the authenticated details API or browser route.
    const unavailableResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === `/api/v1/restaurants/${restaurantId}` &&
        response.request().method() === 'GET'
      );
    });

    await page.goto(`/restaurants/${restaurantId}`);

    const unavailableResponse = await unavailableResponsePromise;

    expect(unavailableResponse.status()).toBe(404);

    const unavailableBody = await unavailableResponse.json();

    expect(unavailableBody).toMatchObject({
      error: {
        code: 'RESTAURANT_NOT_FOUND',
        message: 'The requested restaurant was not found.',
      },
    });

    await expect(
      page.locator('[data-test="restaurant-details-not-found"]'),
    ).toBeVisible();

    // Confirm the database still retains the archived historical record.
    const finalRestaurant = await restaurantData.findById(restaurantId);

    expect(finalRestaurant.status).toBe('archived');
    expect(finalRestaurant.id).toBe(restaurantId);
  });
});