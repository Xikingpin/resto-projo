import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant editing and persistence', () => {
  test('updates a restaurant name and restores the updated value after browser refresh', async ({
    page,
    restaurantOwner,
    restaurantData,
  }) => {
    const originalName = 'E2E Restaurant Before Editing';
    const updatedName = 'E2E Restaurant After Editing';

    await page.goto('/restaurants');

    await expect(
      page.getByRole('heading', { name: 'Your restaurants' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    await page.locator('[data-test="restaurant-name-input"]').fill(
      originalName,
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

    const restaurantCard = page.locator('[data-test="restaurant-card"]');

    await expect(restaurantCard).toHaveCount(1);

    await restaurantCard.locator(
      '[data-test="restaurant-details-link"]',
    ).click();

    await expect(
      page.getByRole('heading', { name: 'Restaurant details' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(originalName);

    await page.locator('[data-test="open-restaurant-edit"]').click();

    const editInput = page.locator('[data-test="restaurant-name-input"]');

    await expect(editInput).toBeVisible();
    await editInput.fill(`  ${updatedName}  `);

    const updateResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === `/api/v1/restaurants/${restaurantId}` &&
        response.request().method() === 'PATCH'
      );
    });

    await page.locator('[data-test="save-restaurant-name"]').click();

    const updateResponse = await updateResponsePromise;

    expect(updateResponse.status()).toBe(200);

    const updateBody = await updateResponse.json();

    expect(updateBody.data.restaurant).toMatchObject({
      id: restaurantId,
      name: updatedName,
      status: 'active',
      membership_role: 'owner',
    });

    await expect(
      page.locator('[data-test="restaurant-update-success"]'),
    ).toHaveText('Restaurant name updated successfully.');

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(updatedName);

    const storedRestaurant = await restaurantData.findById(restaurantId);

    expect(storedRestaurant).toMatchObject({
      id: restaurantId,
      name: updatedName,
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

    const reloadResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === `/api/v1/restaurants/${restaurantId}` &&
        response.request().method() === 'GET'
      );
    });

    await page.reload();

    const reloadResponse = await reloadResponsePromise;

    expect(reloadResponse.status()).toBe(200);

    const reloadBody = await reloadResponse.json();

    expect(reloadBody.data.restaurant).toMatchObject({
      id: restaurantId,
      name: updatedName,
      status: 'active',
      membership_role: 'owner',
    });

    await expect(
      page.locator('[data-test="restaurant-details-content"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(updatedName);
  });
});