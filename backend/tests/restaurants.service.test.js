import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  after,
  before,
  beforeEach,
  test,
} from 'node:test';

import { env } from '../src/config/env.js';
import pool from '../src/database/pool.js';

import {
  RestaurantServiceError,
  createRestaurant,
  listRestaurants,
  getRestaurant,
  updateRestaurant,
  archiveRestaurant,
} from '../src/modules/restaurants/restaurants.service.js';

const TEST_PASSWORD_HASH = '$argon2id$test-only-fixture';

async function createUser(label) {
  const email = `${randomUUID()}@example.test`;

  const { rows } = await pool.query(
    `
      INSERT INTO public.users (
        name,
        email,
        password_hash
      )
      VALUES ($1, $2, $3)
      RETURNING id, name, email
    `,
    [label, email, TEST_PASSWORD_HASH],
  );

  return rows[0];
}

async function createMembership({
  restaurantId,
  userId,
  createdByUserId,
  role = 'staff',
  status = 'active',
}) {
  const { rows } = await pool.query(
    `
      INSERT INTO public.restaurant_memberships (
        restaurant_id,
        user_id,
        role,
        status,
        created_by_user_id
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
    `,
    [
      restaurantId,
      userId,
      role,
      status,
      createdByUserId,
    ],
  );

  return rows[0];
}

async function clearDatabase() {
  await pool.query('DELETE FROM public.restaurant_memberships');
  await pool.query('DELETE FROM public.restaurants');
  await pool.query('DELETE FROM public.user_sessions');
  await pool.query('DELETE FROM public.users');
}

function assertNotFound(error) {
  assert.ok(error instanceof RestaurantServiceError);
  assert.equal(error.status, 404);
  assert.equal(error.code, 'RESTAURANT_NOT_FOUND');
  assert.equal(error.message, 'The requested restaurant was not found.');

  return true;
}

async function captureRestaurantInsertError(sqlState) {
  const originalConnect = pool.connect;
  const queries = [];
  let released = false;

  pool.connect = async () => ({
    async query(sql) {
      const normalizedSql = sql.trim().toUpperCase();

      if (normalizedSql === 'BEGIN') {
        queries.push('BEGIN');

        return {
          rows: [],
        };
      }

      if (normalizedSql.startsWith('INSERT INTO PUBLIC.RESTAURANTS')) {
        queries.push('INSERT');

        const error = new Error('Sensitive database diagnostic.');
        error.code = sqlState;

        throw error;
      }

      if (normalizedSql === 'ROLLBACK') {
        queries.push('ROLLBACK');

        return {
          rows: [],
        };
      }

      throw new Error('Unexpected fake database query.');
    },

    release() {
      released = true;
    },
  });

  try {
    let caughtError;

    try {
      await createRestaurant({
        name: 'Database Error Test Restaurant',
        userId: randomUUID(),
      });
    } catch (error) {
      caughtError = error;
    }

    assert.ok(
      caughtError,
      `Expected database error ${sqlState} to be thrown.`,
    );

    return {
      error: caughtError,
      queries: [...queries],
      released,
    };
  } finally {
    pool.connect = originalConnect;
  }
}

// Protect non-test database environments.
before(async () => {
  assert.equal(env.nodeEnv, 'test');
  assert.equal(env.database.name, 'resto_projo_test');

  const { rows } = await pool.query(`
    SELECT
      current_database() AS database,
      current_user AS database_user,
      to_regclass('public.restaurants') IS NOT NULL
        AS restaurants_exists,
      to_regclass('public.restaurant_memberships') IS NOT NULL
        AS memberships_exists
  `);

  assert.equal(rows[0].database, 'resto_projo_test');
  assert.equal(rows[0].database_user, 'resto_projo_app');
  assert.equal(rows[0].restaurants_exists, true);
  assert.equal(rows[0].memberships_exists, true);
});

beforeEach(async () => {
  assert.equal(env.database.name, 'resto_projo_test');
  await clearDatabase();
});

after(async () => {
  try {
    if (
      env.nodeEnv === 'test'
      && env.database.name === 'resto_projo_test'
    ) {
      const { rows } = await pool.query(`
        SELECT
          current_database() AS database,
          current_user AS database_user
      `);

      if (
        rows[0].database === 'resto_projo_test'
        && rows[0].database_user === 'resto_projo_app'
      ) {
        await clearDatabase();
      }
    }
  } finally {
    await pool.end();
  }
});

test('creates a restaurant and returns its initial Owner role', async () => {
  const owner = await createUser('Service Creation Owner');

  const restaurant = await createRestaurant({
    name: 'Service Created Restaurant',
    userId: owner.id,
  });

  assert.ok(restaurant.id);
  assert.equal(restaurant.name, 'Service Created Restaurant');
  assert.equal(restaurant.status, 'active');
  assert.equal(restaurant.membership_role, 'owner');

  const { rows } = await pool.query(
    `
      SELECT role, status, user_id, created_by_user_id
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
    `,
    [restaurant.id],
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, 'owner');
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[0].user_id, owner.id);
  assert.equal(rows[0].created_by_user_id, owner.id);

  assert.equal(Object.hasOwn(restaurant, 'created_by_user_id'), false);
});

test('lists only the authenticated user accessible restaurants', async () => {
  const owner = await createUser('Service List Owner');
  const outsider = await createUser('Service List Outsider');

  const accessible = await createRestaurant({
    name: 'Service Accessible Restaurant',
    userId: owner.id,
  });

  const inaccessible = await createRestaurant({
    name: 'Service Inaccessible Restaurant',
    userId: outsider.id,
  });

  const restaurants = await listRestaurants(owner.id);

  assert.equal(restaurants.length, 1);
  assert.equal(restaurants[0].id, accessible.id);
  assert.notEqual(restaurants[0].id, inaccessible.id);
});

test('retrieves an authorized restaurant', async () => {
  const owner = await createUser('Service Detail Owner');

  const created = await createRestaurant({
    name: 'Service Detail Restaurant',
    userId: owner.id,
  });

  const restaurant = await getRestaurant(created.id, owner.id);

  assert.equal(restaurant.id, created.id);
  assert.equal(restaurant.name, 'Service Detail Restaurant');
  assert.equal(restaurant.membership_role, 'owner');
});

test('uses the same not-found error for nonexistent and inaccessible restaurants', async () => {
  const owner = await createUser('Service Access Owner');
  const outsider = await createUser('Service Access Outsider');

  const created = await createRestaurant({
    name: 'Service Access Restricted Restaurant',
    userId: owner.id,
  });

  await assert.rejects(
    getRestaurant(created.id, outsider.id),
    assertNotFound,
  );

  await assert.rejects(
    getRestaurant(
      '00000000-0000-4000-8000-000000000000',
      outsider.id,
    ),
    assertNotFound,
  );
});

test('updates a restaurant through an authorized Administrator membership', async () => {
  const owner = await createUser('Service Update Owner');
  const administrator = await createUser('Service Update Administrator');

  const restaurant = await createRestaurant({
    name: 'Service Original Name',
    userId: owner.id,
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'active',
  });

  const updated = await updateRestaurant({
    restaurantId: restaurant.id,
    userId: administrator.id,
    name: 'Service Updated Name',
  });

  assert.equal(updated.id, restaurant.id);
  assert.equal(updated.name, 'Service Updated Name');
  assert.equal(updated.membership_role, 'administrator');

  const ownerUpdate = await updateRestaurant({
    restaurantId: restaurant.id,
    userId: owner.id,
    name: 'Updated By Owner',
  });

  assert.ok(ownerUpdate);
  assert.equal(ownerUpdate.name, 'Updated By Owner');
  assert.equal(ownerUpdate.membership_role, 'owner');
});

test('archives a restaurant and retains its historical memberships', async () => {
  const owner = await createUser('Service Archive Owner');
  const staff = await createUser('Service Archive Staff');

  const restaurant = await createRestaurant({
    name: 'Service Archive Restaurant',
    userId: owner.id,
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const archived = await archiveRestaurant(restaurant.id, owner.id);

  assert.equal(archived.id, restaurant.id);
  assert.equal(archived.status, 'archived');
  assert.equal(archived.membership_role, 'owner');

  const restaurantResult = await pool.query(
    'SELECT id, status FROM public.restaurants WHERE id = $1',
    [restaurant.id],
  );

  assert.equal(restaurantResult.rowCount, 1);
  assert.equal(restaurantResult.rows[0].status, 'archived');

  const memberships = await pool.query(
    `
      SELECT user_id
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
    `,
    [restaurant.id],
  );

  assert.equal(memberships.rowCount, 2);

  await assert.rejects(
    getRestaurant(restaurant.id, owner.id),
    assertNotFound,
  );

  await assert.rejects(
    archiveRestaurant(restaurant.id, owner.id),
    assertNotFound,
  );
});

test('translates database reference violations into safe application errors', async () => {
  await assert.rejects(
    createRestaurant({
      name: 'Invalid Owner Reference Restaurant',
      userId: randomUUID(),
    }),
    (error) => {
      assert.ok(error instanceof RestaurantServiceError);
      assert.equal(error.status, 409);
      assert.equal(error.code, 'RESTAURANT_REFERENCE_CONFLICT');
      assert.equal(
        error.message,
        'The restaurant operation conflicts with an existing relationship.',
      );

      assert.equal(error.message.includes('23503'), false);
      assert.equal(error.message.includes('foreign key'), false);

      return true;
    },
  );

  const { rows } = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurants
      WHERE name = 'Invalid Owner Reference Restaurant'
    `,
  );

  assert.equal(rows[0].count, 0);
});
test('translates unique, not-null, and check constraint violations into safe application errors', async () => {
  const cases = [
    {
      sqlState: '23505',
      status: 409,
      code: 'RESTAURANT_CONFLICT',
      message: 'The restaurant operation conflicts with an existing record.',
    },
    {
      sqlState: '23502',
      status: 400,
      code: 'INVALID_RESTAURANT_DATA',
      message: 'The supplied restaurant data is invalid.',
    },
    {
      sqlState: '23514',
      status: 400,
      code: 'INVALID_RESTAURANT_DATA',
      message: 'The supplied restaurant data is invalid.',
    },
  ];

  for (const testCase of cases) {
    const result = await captureRestaurantInsertError(testCase.sqlState);

    assert.ok(result.error instanceof RestaurantServiceError);
    assert.equal(result.error.status, testCase.status);
    assert.equal(result.error.code, testCase.code);
    assert.equal(result.error.message, testCase.message);

    assert.equal(result.error.message.includes(testCase.sqlState), false);
    assert.equal(
      result.error.message.includes('Sensitive database diagnostic.'),
      false,
    );

    assert.deepEqual(
      result.queries,
      ['BEGIN', 'INSERT', 'ROLLBACK'],
    );

    assert.equal(result.released, true);
  }
});

test('preserves unrecognized database errors for centralized handling', async () => {
  const result = await captureRestaurantInsertError('08006');

  assert.ok(result.error instanceof Error);
  assert.equal(result.error instanceof RestaurantServiceError, false);
  assert.equal(result.error.code, '08006');
  assert.equal(result.error.message, 'Sensitive database diagnostic.');

  assert.deepEqual(
    result.queries,
    ['BEGIN', 'INSERT', 'ROLLBACK'],
  );

  assert.equal(result.released, true);
});
