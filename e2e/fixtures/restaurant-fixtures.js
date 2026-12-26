import { test as authTest } from './auth-fixtures.js';

import {
  assertE2EDatabaseIdentity,
  createE2EDatabasePool,
} from '../../backend/scripts/e2e-test-database.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateUuid(value, description) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new TypeError(`Restaurant fixture received an invalid ${description}.`);
  }
}

export const test = authTest.extend({
  restaurantOwner: async ({ page, testAccounts }, use) => {
    const account = await testAccounts.create({
      name: 'E2E Restaurant Owner',
    });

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

    if (loginResponse.status() !== 200) {
      throw new Error(
        `Restaurant Owner login failed with HTTP ${loginResponse.status()}.`,
      );
    }

    const loginBody = await loginResponse.json();

    if (
      loginBody.data?.user?.id !== account.id ||
      typeof loginBody.data?.csrf_token !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(loginBody.data.csrf_token)
    ) {
      throw new Error('Restaurant Owner session verification failed.');
    }

    await use(account);
  },

  restaurantData: async ({ restaurantOwner, testAccounts }, use) => {
    // Keep both dependencies active until restaurant verification finishes.
    // Account cleanup then runs after this fixture and removes test-owned
    // restaurants and their associated membership records.
    void restaurantOwner;
    void testAccounts;

    const pool = createE2EDatabasePool();

    let fixtureError;
    let shutdownError;

    const database = {
      async findById(restaurantId) {
        validateUuid(restaurantId, 'restaurant ID');

        const result = await pool.query(
          `
            SELECT
              id,
              name,
              status,
              created_by_user_id,
              created_at,
              updated_at
            FROM public.restaurants
            WHERE id = $1::uuid
          `,
          [restaurantId],
        );

        return result.rows[0] ?? null;
      },

      async membershipsFor(restaurantId) {
        validateUuid(restaurantId, 'restaurant ID');

        const result = await pool.query(
          `
            SELECT
              restaurant_id,
              user_id,
              role,
              status,
              created_by_user_id,
              created_at,
              updated_at
            FROM public.restaurant_memberships
            WHERE restaurant_id = $1::uuid
            ORDER BY user_id ASC
          `,
          [restaurantId],
        );

        return result.rows;
      },

      async findMembership(restaurantId, userId) {
        validateUuid(restaurantId, 'restaurant ID');
        validateUuid(userId, 'user ID');

        const result = await pool.query(
          `
            SELECT
              restaurant_id,
              user_id,
              role,
              status,
              created_by_user_id,
              created_at,
              updated_at
            FROM public.restaurant_memberships
            WHERE restaurant_id = $1::uuid
              AND user_id = $2::uuid
          `,
          [restaurantId, userId],
        );

        return result.rows[0] ?? null;
      },
    };

    try {
      await assertE2EDatabaseIdentity(pool);
      await use(database);
    } catch (error) {
      fixtureError = error;
    }

    try {
      await pool.end();
    } catch (error) {
      shutdownError = error;
    }

    if (fixtureError && shutdownError) {
      throw new AggregateError(
        [fixtureError, shutdownError],
        'Restaurant fixture execution and database pool shutdown both failed.',
      );
    }

    if (fixtureError) {
      throw fixtureError;
    }

    if (shutdownError) {
      throw shutdownError;
    }
  },
});