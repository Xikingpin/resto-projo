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
  createRestaurantWithOwner,
  listAccessibleRestaurants,
  findAccessibleRestaurant,
  updateAccessibleRestaurant,
  archiveOwnedRestaurant,
} from '../src/modules/restaurants/restaurants.repository.js';

const TEST_PASSWORD_HASH = '$argon2id$test-only-fixture';

async function createUser(label = 'Restaurant Repository Test User') {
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

async function createRestaurant({
  ownerId,
  name = `Restaurant ${randomUUID()}`,
  status = 'active',
}) {
  const result = await createRestaurantWithOwner({
    name,
    userId: ownerId,
  });

  if (status !== 'active') {
    await pool.query(
      `
        UPDATE public.restaurants
        SET status = $2
        WHERE id = $1
      `,
      [result.restaurant.id, status],
    );
  }

  return result;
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

// Protect development and production data.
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

// Each test starts with isolated fixtures.
beforeEach(async () => {
  assert.equal(env.database.name, 'resto_projo_test');
  await clearDatabase();
});

// Clean up while respecting restrictive foreign keys.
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

test('creates a restaurant and its initial active Owner membership atomically', async () => {
  const owner = await createUser('Initial Restaurant Owner');

  const result = await createRestaurantWithOwner({
    name: 'Acacia Kitchen',
    userId: owner.id,
  });

  assert.equal(result.restaurant.name, 'Acacia Kitchen');
  assert.equal(result.restaurant.status, 'active');
  assert.equal(result.restaurant.created_by_user_id, undefined);

  assert.ok(result.restaurant.id);
  assert.ok(result.restaurant.created_at instanceof Date);
  assert.ok(result.restaurant.updated_at instanceof Date);

  assert.equal(result.membership.restaurant_id, result.restaurant.id);
  assert.equal(result.membership.user_id, owner.id);
  assert.equal(result.membership.role, 'owner');
  assert.equal(result.membership.status, 'active');

  const { rows } = await pool.query(
    `
      SELECT
        restaurant_id,
        user_id,
        role,
        status,
        created_by_user_id
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
    `,
    [result.restaurant.id],
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, owner.id);
  assert.equal(rows[0].role, 'owner');
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[0].created_by_user_id, owner.id);

  const restaurantCount = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurants
      WHERE id = $1
    `,
    [result.restaurant.id],
  );

  assert.equal(restaurantCount.rows[0].count, 1);
});

test('rolls back restaurant creation if initial Owner membership insertion fails', async () => {
  const owner = await createUser('Rollback Test Owner');
  const name = `Rollback Test ${randomUUID()}`;

  const originalConnect = pool.connect;

  // Simulate a failure at the second INSERT while allowing the real
  // PostgreSQL transaction, restaurant INSERT and ROLLBACK to execute.
  pool.connect = async (...args) => {
    const client = await originalConnect.apply(pool, args);

    return {
      query: async (...queryArgs) => {
        const statement = typeof queryArgs[0] === 'string'
          ? queryArgs[0]
          : queryArgs[0]?.text ?? '';

        if (
          /^\s*INSERT\s+INTO\s+public\.restaurant_memberships\b/i
            .test(statement)
        ) {
          const error = new Error('Simulated membership insertion failure.');
          error.code = '23514';
          throw error;
        }

        return client.query(...queryArgs);
      },

      release: (error) => client.release(error),
    };
  };

  try {
    await assert.rejects(
      createRestaurantWithOwner({
        name,
        userId: owner.id,
      }),
      /Simulated membership insertion failure/,
    );
  } finally {
    pool.connect = originalConnect;
  }

  const { rows } = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurants
      WHERE name = $1
    `,
    [name],
  );

  assert.equal(
    rows[0].count,
    0,
    'Restaurant must not survive a failed initial Owner insertion.',
  );
});

test('lists only active restaurants with active memberships', async () => {
  const user = await createUser('Restaurant List User');
  const pendingOwner = await createUser('Pending Membership Owner');

  const accessible = await createRestaurant({
    ownerId: user.id,
    name: 'Accessible Restaurant',
  });

  await createRestaurant({
    ownerId: user.id,
    name: 'Suspended Restaurant',
    status: 'suspended',
  });

  await createRestaurant({
    ownerId: user.id,
    name: 'Archived Restaurant',
    status: 'archived',
  });

  const pendingRestaurant = await createRestaurant({
    ownerId: pendingOwner.id,
    name: 'Pending Membership Restaurant',
  });

  await createMembership({
    restaurantId: pendingRestaurant.restaurant.id,
    userId: user.id,
    createdByUserId: pendingOwner.id,
    role: 'staff',
    status: 'pending',
  });

  const restaurants = await listAccessibleRestaurants(user.id);

  assert.equal(restaurants.length, 1);
  assert.equal(restaurants[0].id, accessible.restaurant.id);
  assert.equal(restaurants[0].name, 'Accessible Restaurant');
  assert.equal(restaurants[0].status, 'active');
  assert.equal(restaurants[0].membership_role, 'owner');
});

test('lists restaurants with the caller membership role', async () => {
  const owner = await createUser('List Role Owner');
  const staff = await createUser('List Role Staff');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Restaurant With Staff',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const restaurants = await listAccessibleRestaurants(staff.id);

  assert.equal(restaurants.length, 1);
  assert.equal(restaurants[0].id, created.restaurant.id);
  assert.equal(restaurants[0].membership_role, 'staff');
});

test('retrieves an individual restaurant only for an active member', async () => {
  const owner = await createUser('Restaurant Detail Owner');
  const member = await createUser('Restaurant Detail Member');
  const outsider = await createUser('Restaurant Detail Outsider');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Restaurant Detail Test',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: member.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const ownerResult = await findAccessibleRestaurant(
    created.restaurant.id,
    owner.id,
  );

  assert.ok(ownerResult);
  assert.equal(ownerResult.id, created.restaurant.id);
  assert.equal(ownerResult.membership_role, 'owner');

  const memberResult = await findAccessibleRestaurant(
    created.restaurant.id,
    member.id,
  );

  assert.ok(memberResult);
  assert.equal(memberResult.membership_role, 'staff');

  const outsiderResult = await findAccessibleRestaurant(
    created.restaurant.id,
    outsider.id,
  );

  assert.equal(outsiderResult, null);
});

test('does not retrieve nonexistent or inaccessible restaurant IDs', async () => {
  const user = await createUser('Restaurant Missing Record User');

  const missing = await findAccessibleRestaurant(
    '00000000-0000-4000-8000-000000000000',
    user.id,
  );

  assert.equal(missing, null);
});

test('does not retrieve suspended or archived restaurants', async () => {
  const owner = await createUser('Restaurant Lifecycle Owner');

  const suspended = await createRestaurant({
    ownerId: owner.id,
    name: 'Suspended Detail Restaurant',
    status: 'suspended',
  });

  const archived = await createRestaurant({
    ownerId: owner.id,
    name: 'Archived Detail Restaurant',
    status: 'archived',
  });

  const suspendedResult = await findAccessibleRestaurant(
    suspended.restaurant.id,
    owner.id,
  );

  const archivedResult = await findAccessibleRestaurant(
    archived.restaurant.id,
    owner.id,
  );

  assert.equal(suspendedResult, null);
  assert.equal(archivedResult, null);
});
test('updates restaurants for Owners and Administrators', async () => {
  const owner = await createUser('Update Owner');
  const administrator = await createUser('Update Administrator');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Original Restaurant Name',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'active',
  });

  const ownerUpdate = await updateAccessibleRestaurant(
    created.restaurant.id,
    owner.id,
    'Updated By Owner',
  );

  assert.ok(ownerUpdate);
  assert.equal(ownerUpdate.name, 'Updated By Owner');
  assert.equal(ownerUpdate.status, 'active');
  assert.equal(ownerUpdate.membership_role, 'owner');

  const administratorUpdate = await updateAccessibleRestaurant(
    created.restaurant.id,
    administrator.id,
    'Updated By Administrator',
  );

  assert.ok(administratorUpdate);
  assert.equal(administratorUpdate.name, 'Updated By Administrator');
  assert.equal(administratorUpdate.membership_role, 'administrator');
});

test('denies restaurant updates to Staff and unrelated users', async () => {
  const owner = await createUser('Update Access Owner');
  const staff = await createUser('Update Access Staff');
  const outsider = await createUser('Update Access Outsider');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Protected Restaurant',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const staffResult = await updateAccessibleRestaurant(
    created.restaurant.id,
    staff.id,
    'Unauthorized Staff Update',
  );

  const outsiderResult = await updateAccessibleRestaurant(
    created.restaurant.id,
    outsider.id,
    'Unauthorized Outsider Update',
  );

  assert.equal(staffResult, null);
  assert.equal(outsiderResult, null);

  const { rows } = await pool.query(
    'SELECT name FROM public.restaurants WHERE id = $1',
    [created.restaurant.id],
  );

  assert.equal(rows[0].name, 'Protected Restaurant');
});

test('denies restaurant updates through suspended or revoked memberships', async () => {
  const owner = await createUser('Lifecycle Update Owner');
  const suspendedMember = await createUser('Suspended Update Member');
  const revokedMember = await createUser('Revoked Update Member');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Membership Lifecycle Restaurant',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: suspendedMember.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'suspended',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: revokedMember.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'revoked',
  });

  const suspendedResult = await updateAccessibleRestaurant(
    created.restaurant.id,
    suspendedMember.id,
    'Unauthorized Suspended Update',
  );

  const revokedResult = await updateAccessibleRestaurant(
    created.restaurant.id,
    revokedMember.id,
    'Unauthorized Revoked Update',
  );

  assert.equal(suspendedResult, null);
  assert.equal(revokedResult, null);
});

test('does not update suspended or archived restaurants', async () => {
  const owner = await createUser('Restaurant Status Update Owner');

  const suspended = await createRestaurant({
    ownerId: owner.id,
    name: 'Suspended Update Restaurant',
    status: 'suspended',
  });

  const archived = await createRestaurant({
    ownerId: owner.id,
    name: 'Archived Update Restaurant',
    status: 'archived',
  });

  const suspendedResult = await updateAccessibleRestaurant(
    suspended.restaurant.id,
    owner.id,
    'Attempted Suspended Update',
  );

  const archivedResult = await updateAccessibleRestaurant(
    archived.restaurant.id,
    owner.id,
    'Attempted Archived Update',
  );

  assert.equal(suspendedResult, null);
  assert.equal(archivedResult, null);
});

test('archives restaurants without deleting historical records', async () => {
  const owner = await createUser('Archival Owner');
  const staff = await createUser('Archival Staff');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Restaurant To Archive',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const result = await archiveOwnedRestaurant(
    created.restaurant.id,
    owner.id,
  );

  assert.ok(result);
  assert.equal(result.id, created.restaurant.id);
  assert.equal(result.name, 'Restaurant To Archive');
  assert.equal(result.status, 'archived');
  assert.equal(result.membership_role, 'owner');

  const restaurantResult = await pool.query(
    'SELECT id, status FROM public.restaurants WHERE id = $1',
    [created.restaurant.id],
  );

  assert.equal(restaurantResult.rowCount, 1);
  assert.equal(restaurantResult.rows[0].status, 'archived');

  const membershipResult = await pool.query(
    `
      SELECT user_id, role, status
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
      ORDER BY user_id
    `,
    [created.restaurant.id],
  );

  assert.equal(membershipResult.rowCount, 2);

  const ownerMembership = membershipResult.rows.find(
    (membership) => membership.user_id === owner.id,
  );

  const staffMembership = membershipResult.rows.find(
    (membership) => membership.user_id === staff.id,
  );

  assert.equal(ownerMembership.role, 'owner');
  assert.equal(ownerMembership.status, 'active');
  assert.equal(staffMembership.role, 'staff');
  assert.equal(staffMembership.status, 'active');

  // Archival must immediately remove normal access.
  assert.equal(
    await findAccessibleRestaurant(created.restaurant.id, owner.id),
    null,
  );

  assert.deepEqual(
    await listAccessibleRestaurants(owner.id),
    [],
  );
});

test('denies restaurant archival to Administrators, Staff, and outsiders', async () => {
  const owner = await createUser('Archival Authorization Owner');
  const administrator = await createUser('Archival Administrator');
  const staff = await createUser('Archival Staff Member');
  const outsider = await createUser('Archival Outsider');

  const created = await createRestaurant({
    ownerId: owner.id,
    name: 'Archive Protected Restaurant',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'active',
  });

  await createMembership({
    restaurantId: created.restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  for (const user of [administrator, staff, outsider]) {
    const result = await archiveOwnedRestaurant(
      created.restaurant.id,
      user.id,
    );

    assert.equal(result, null);
  }

  const { rows } = await pool.query(
    'SELECT status FROM public.restaurants WHERE id = $1',
    [created.restaurant.id],
  );

  assert.equal(rows[0].status, 'active');
});

test('does not archive suspended, archived, or nonexistent restaurants', async () => {
  const owner = await createUser('Archive Lifecycle Owner');

  const suspended = await createRestaurant({
    ownerId: owner.id,
    name: 'Suspended Archive Target',
    status: 'suspended',
  });

  const archived = await createRestaurant({
    ownerId: owner.id,
    name: 'Previously Archived Target',
    status: 'archived',
  });

  assert.equal(
    await archiveOwnedRestaurant(suspended.restaurant.id, owner.id),
    null,
  );

  assert.equal(
    await archiveOwnedRestaurant(archived.restaurant.id, owner.id),
    null,
  );

  assert.equal(
    await archiveOwnedRestaurant(
      '00000000-0000-4000-8000-000000000000',
      owner.id,
    ),
    null,
  );
});