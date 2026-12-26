import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

test.describe('Restaurant authentication and ownership authorization', () => {
  test('denies unauthenticated browser and API access to restaurant functionality', async ({
    page,
    request,
  }) => {
    const listResponse = await request.get('/api/v1/restaurants');

    expect(listResponse.status()).toBe(401);

    const listBody = await listResponse.json();

    expect(listBody).toMatchObject({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.',
      },
    });

    const createResponse = await request.post('/api/v1/restaurants', {
      data: {
        name: 'Unauthenticated Restaurant Attempt',
      },
    });

    expect(createResponse.status()).toBe(401);

    const createBody = await createResponse.json();

    expect(createBody).toMatchObject({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.',
      },
    });

    await page.goto('/restaurants');

    await expect(page).toHaveURL((url) => (
      url.pathname === '/login' &&
      url.searchParams.get('redirect') === '/restaurants'
    ));

    await expect(
      page.getByRole('heading', { name: 'Sign In' }),
    ).toBeVisible();
  });

  test('prevents another authenticated user from listing, viewing, editing or archiving an Owner restaurant', async ({
    browser,
    page,
    request,
    restaurantOwner,
    restaurantData,
    testAccounts,
  }) => {
    const restaurantName = 'E2E Private Owner Restaurant';
    const attemptedName = 'Unauthorized Restaurant Modification';

    // Create a restaurant as the authenticated Owner through the browser.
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

    expect(creationIdIsValid(restaurantId)).toBe(true);

    // Create a completely separate authenticated user.
    const outsider = await testAccounts.create({
      name: 'E2E Unauthorized Restaurant User',
    });

    // Authenticate the API request context as the second user.
    // These calls bypass browser visibility controls and exercise
    // the actual backend authorization rules.
    const loginResponse = await request.post('/api/v1/auth/login', {
      data: {
        email: outsider.email,
        password: outsider.password,
      },
    });

    expect(loginResponse.status()).toBe(200);

    const loginBody = await loginResponse.json();
    const csrfToken = loginBody.data.csrf_token;

    expect(loginBody.data.user).toMatchObject({
      id: outsider.id,
      email: outsider.email,
    });

    expect(csrfToken).toMatch(/^[a-f0-9]{64}$/i);

    // The second user must see only their own accessible restaurants.
    const listResponse = await request.get('/api/v1/restaurants');

    expect(listResponse.status()).toBe(200);

    const listBody = await listResponse.json();

    expect(listBody.data.restaurants).toEqual([]);

    // Retrieve, update and archive must all return the same not-found
    // response used for nonexistent or inaccessible restaurants.
    const detailResponse = await request.get(
      `/api/v1/restaurants/${restaurantId}`,
    );

    expect(detailResponse.status()).toBe(404);

    const detailBody = await detailResponse.json();

    expect(detailBody.error).toMatchObject({
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    });

    const updateResponse = await request.patch(
      `/api/v1/restaurants/${restaurantId}`,
      {
        data: {
          name: attemptedName,
        },
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    );

    expect(updateResponse.status()).toBe(404);

    const updateBody = await updateResponse.json();

    expect(updateBody.error).toMatchObject({
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    });

    const archiveResponse = await request.delete(
      `/api/v1/restaurants/${restaurantId}`,
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    );

    expect(archiveResponse.status()).toBe(404);

    const archiveBody = await archiveResponse.json();

    expect(archiveBody.error).toMatchObject({
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    });

    // Verify the unauthorized requests did not change the database.
    const storedRestaurant = await restaurantData.findById(restaurantId);

    expect(storedRestaurant).toMatchObject({
      id: restaurantId,
      name: restaurantName,
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    expect(storedRestaurant.name).not.toBe(attemptedName);

    const memberships = await restaurantData.membershipsFor(restaurantId);

    expect(memberships).toHaveLength(1);

    expect(memberships[0]).toMatchObject({
      restaurant_id: restaurantId,
      user_id: restaurantOwner.id,
      role: 'owner',
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });

    expect(
      await restaurantData.findMembership(restaurantId, outsider.id),
    ).toBeNull();

    // Also verify that the second user receives the unavailable state
    // in a real browser session, not merely from the API.
    const outsiderContext = await browser.newContext();

    try {
      const outsiderPage = await outsiderContext.newPage();

      await outsiderPage.goto('/login');

      await outsiderPage.getByLabel('Email').fill(outsider.email);
      await outsiderPage.getByLabel('Password', { exact: true }).fill(
        outsider.password,
      );

      const browserLoginPromise = outsiderPage.waitForResponse((response) => {
        const url = new URL(response.url());

        return (
          url.pathname === '/api/v1/auth/login' &&
          response.request().method() === 'POST'
        );
      });

      await outsiderPage.getByRole('button', { name: 'Sign In' }).click();

      const browserLogin = await browserLoginPromise;

      expect(browserLogin.status()).toBe(200);

      await expect(outsiderPage).toHaveURL(/\/dashboard$/);

      const browserDetailResponsePromise = outsiderPage.waitForResponse(
        (response) => {
          const url = new URL(response.url());

          return (
            url.pathname === `/api/v1/restaurants/${restaurantId}` &&
            response.request().method() === 'GET'
          );
        },
      );

      await outsiderPage.goto(`/restaurants/${restaurantId}`);

      const browserDetailResponse = await browserDetailResponsePromise;

      expect(browserDetailResponse.status()).toBe(404);

      await expect(
        outsiderPage.locator('[data-test="restaurant-details-not-found"]'),
      ).toBeVisible();

      await expect(
        outsiderPage.locator('[data-test="restaurant-edit-actions"]'),
      ).toHaveCount(0);
    } finally {
      await outsiderContext.close();
    }

    // Final database check after both API and browser attempts.
    const finalRestaurant = await restaurantData.findById(restaurantId);

    expect(finalRestaurant).toMatchObject({
      id: restaurantId,
      name: restaurantName,
      status: 'active',
      created_by_user_id: restaurantOwner.id,
    });
  });
});

function creationIdIsValid(restaurantId) {
  return (
    typeof restaurantId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      restaurantId,
    )
  );
}