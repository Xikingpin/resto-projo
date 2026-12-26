import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant creation and persistence', () => {
  test('creates a restaurant, persists its Owner membership, lists it and opens its details', async ({
    page,
    restaurantOwner,
    restaurantData,
  }) => {
    const restaurantName = 'E2E Creation Journey Restaurant';

    // A newly registered Owner must initially have no accessible restaurants.
    const initialListResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === '/api/v1/restaurants' &&
        response.request().method() === 'GET'
      );
    });

    await page.goto('/restaurants');

    await expect(
      page.getByRole('heading', { name: 'Your restaurants' }),
    ).toBeVisible();

    const initialListResponse = await initialListResponsePromise;

    expect(initialListResponse.status()).toBe(200);

    const initialListBody = await initialListResponse.json();

    expect(initialListBody.data.restaurants).toEqual([]);

    await expect(
      page.locator('[data-test="restaurants-empty"]'),
    ).toBeVisible();

    // Create through the real browser form.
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
    const restaurant = creationBody.data.restaurant;

    expect(restaurant).toMatchObject({
      name: restaurantName,
      status: 'active',
      membership_role: 'owner',
    });

    expect(restaurant.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(restaurant.created_at).toBeTruthy();
    expect(restaurant.updated_at).toBeTruthy();

    await expect(
      page.locator('[data-test="restaurant-create-success"]'),
    ).toHaveText(`${restaurantName} was created successfully.`);

    // Verify actual database persistence and trusted ownership.
    const storedRestaurant = await restaurantData.findById(restaurant.id);

    expect(storedRestaurant).toMatchObject({
      id: restaurant.id,
      name: restaurantName,
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    const ownerMembership = await restaurantData.findMembership(
      restaurant.id,
      restaurantOwner.id,
    );

    expect(ownerMembership).toMatchObject({
      restaurant_id: restaurant.id,
      user_id: restaurantOwner.id,
      role: 'owner',
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    const memberships = await restaurantData.membershipsFor(restaurant.id);

    expect(memberships).toHaveLength(1);

    // Verify the restaurant is present in the refreshed browser listing.
    const restaurantCard = page.locator('[data-test="restaurant-card"]');

    await expect(restaurantCard).toHaveCount(1);

    await expect(
      restaurantCard.getByRole('heading', { name: restaurantName }),
    ).toBeVisible();

    await expect(restaurantCard).toContainText('Active');
    await expect(restaurantCard).toContainText('Owner');

    // Open the restaurant and verify individual retrieval.
    const detailsResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());

      return (
        url.pathname === `/api/v1/restaurants/${restaurant.id}` &&
        response.request().method() === 'GET'
      );
    });

    await restaurantCard.locator('[data-test="restaurant-details-link"]').click();

    const detailsResponse = await detailsResponsePromise;

    expect(detailsResponse.status()).toBe(200);

    const detailsBody = await detailsResponse.json();

    expect(detailsBody.data.restaurant).toMatchObject({
      id: restaurant.id,
      name: restaurantName,
      status: 'active',
      membership_role: 'owner',
    });

    await expect(page).toHaveURL(
      new RegExp(`/restaurants/${restaurant.id}$`),
    );

    await expect(
      page.getByRole('heading', { name: 'Restaurant details' }),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-details-content"]'),
    ).toBeVisible();

    await expect(
      page.locator('[data-test="restaurant-name"]'),
    ).toHaveText(restaurantName);

    await expect(
      page.locator('[data-test="restaurant-id"]'),
    ).toHaveText(restaurant.id);

    await expect(
      page.locator('[data-test="restaurant-status"]'),
    ).toHaveText('Active');

    await expect(
      page.locator('[data-test="restaurant-membership-role"]'),
    ).toHaveText('Owner');
  });
});