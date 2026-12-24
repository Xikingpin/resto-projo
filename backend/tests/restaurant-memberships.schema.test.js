import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';

import { env } from '../src/config/env.js';
import pool from '../src/database/pool.js';

const TEST_PASSWORD_HASH = '$argon2id$test-only-fixture';

async function expectPostgresError(operation, expectedCode) {
  await assert.rejects(operation, (error) => {
    assert.equal(
      error.code,
      expectedCode,
      `Expected PostgreSQL error ${expectedCode}; received ${error.code}: ${error.message}`,
    );

    return true;
  });
}

async function createUser(label = 'Restaurant Test User') {
  const email = `${randomUUID()}@example.test`;

  const { rows } = await pool.query(
    `
      INSERT INTO public.users (name, email, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id, name, email
    `,
    [label, email, TEST_PASSWORD_HASH],
  );

  return rows[0];
}

async function createRestaurant(
  createdByUserId,
  {
    name = `Restaurant ${randomUUID()}`,
    status = 'active',
  } = {},
) {
  const { rows } = await pool.query(
    `
      INSERT INTO public.restaurants (
        name,
        status,
        created_by_user_id
      )
      VALUES ($1, $2, $3)
      RETURNING *
    `,
    [name, status, createdByUserId],
  );

  return rows[0];
}

async function createMembership({
  restaurantId,
  userId,
  role = 'staff',
  status = 'active',
  createdByUserId = userId,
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
      RETURNING *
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

async function createRestaurantWithOwner(
  owner,
  options = {},
) {
  const restaurant = await createRestaurant(owner.id, options);

  const membership = await createMembership({
    restaurantId: restaurant.id,
    userId: owner.id,
    role: 'owner',
    status: 'active',
    createdByUserId: owner.id,
  });

  return { restaurant, membership };
}

async function clearDatabase() {
  await pool.query('DELETE FROM public.restaurant_memberships');
  await pool.query('DELETE FROM public.restaurants');
  await pool.query('DELETE FROM public.user_sessions');
  await pool.query('DELETE FROM public.users');
}

// Protect development data and verify that migrations have been applied.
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

// Each test starts with an empty database fixture.
beforeEach(async () => {
  assert.equal(env.database.name, 'resto_projo_test');
  await clearDatabase();
});

// Remove test records without touching any other database.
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

test('creates restaurants with required fields, generated UUIDs, and timestamps', async () => {
  const owner = await createUser('Restaurant Creator');

  const { restaurant, membership } = await createRestaurantWithOwner(
    owner,
    {
      name: 'Acacia Kitchen',
    },
  );

  assert.match(
    restaurant.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );

  assert.equal(restaurant.name, 'Acacia Kitchen');
  assert.equal(restaurant.status, 'active');
  assert.equal(restaurant.created_by_user_id, owner.id);

  assert.ok(restaurant.created_at instanceof Date);
  assert.ok(restaurant.updated_at instanceof Date);
  assert.ok(restaurant.created_at <= restaurant.updated_at);

  assert.equal(membership.role, 'owner');
  assert.equal(membership.status, 'active');
  assert.equal(membership.user_id, owner.id);
  assert.equal(membership.created_by_user_id, owner.id);

  // Duplicate restaurant names are intentionally permitted.
  const secondRestaurant = await createRestaurantWithOwner(
    owner,
    {
      name: 'Acacia Kitchen',
    },
  );

  assert.notEqual(restaurant.id, secondRestaurant.restaurant.id);
  assert.equal(secondRestaurant.restaurant.name, restaurant.name);

  // Ownership must not be duplicated on the restaurants table.
  const columns = await pool.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'restaurants'
  `);

  assert.equal(
    columns.rows.some((column) => column.column_name === 'owner_id'),
    false,
  );
});

test('supports many-to-many memberships with independent restaurant roles', async () => {
  const alice = await createUser('Alice');
  const bob = await createUser('Bob');
  const charlie = await createUser('Charlie');

  const first = await createRestaurantWithOwner(alice, {
    name: 'First Restaurant',
  });

  const second = await createRestaurantWithOwner(bob, {
    name: 'Second Restaurant',
  });

  await createMembership({
    restaurantId: first.restaurant.id,
    userId: bob.id,
    role: 'administrator',
    createdByUserId: alice.id,
  });

  await createMembership({
    restaurantId: first.restaurant.id,
    userId: charlie.id,
    role: 'staff',
    createdByUserId: alice.id,
  });

  // Alice has different roles in different restaurants.
  await createMembership({
    restaurantId: second.restaurant.id,
    userId: alice.id,
    role: 'staff',
    createdByUserId: bob.id,
  });

  const { rows } = await pool.query(`
    SELECT restaurant_id, user_id, role, status
    FROM public.restaurant_memberships
    ORDER BY restaurant_id, user_id
  `);

  assert.equal(rows.length, 5);

  const aliceMemberships = rows.filter(
    (membership) => membership.user_id === alice.id,
  );

  assert.equal(aliceMemberships.length, 2);

  assert.deepEqual(
    aliceMemberships.map((membership) => membership.role).sort(),
    ['owner', 'staff'],
  );

  assert.equal(
    rows.filter(
      (membership) => membership.restaurant_id === first.restaurant.id,
    ).length,
    3,
  );

  assert.equal(
    rows.filter(
      (membership) => membership.restaurant_id === second.restaurant.id,
    ).length,
    2,
  );

  assert.equal(first.membership.role, 'owner');
  assert.equal(second.membership.role, 'owner');
});

test('rejects duplicate memberships for the same restaurant and user', async () => {
  const owner = await createUser('Duplicate Test Owner');
  const staff = await createUser('Duplicate Test Staff');

  const { restaurant } = await createRestaurantWithOwner(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    role: 'staff',
    status: 'active',
    createdByUserId: owner.id,
  });

  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: staff.id,
      role: 'administrator',
      status: 'active',
      createdByUserId: owner.id,
    }),
    '23505',
  );
});

test('rejects invalid restaurant, user, and membership creator foreign keys', async () => {
  const creator = await createUser('Foreign Key Creator');
  const member = await createUser('Foreign Key Member');

  const { restaurant } = await createRestaurantWithOwner(creator);

  // restaurants.created_by_user_id
  await expectPostgresError(
    createRestaurant(randomUUID()),
    '23503',
  );

  // restaurant_memberships.restaurant_id
  await expectPostgresError(
    createMembership({
      restaurantId: randomUUID(),
      userId: member.id,
      createdByUserId: creator.id,
    }),
    '23503',
  );

  // restaurant_memberships.user_id
  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: randomUUID(),
      createdByUserId: creator.id,
    }),
    '23503',
  );

  // restaurant_memberships.created_by_user_id
  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: member.id,
      createdByUserId: randomUUID(),
    }),
    '23503',
  );
});

test('enforces restaurant name and status constraints', async () => {
  const creator = await createUser('Restaurant Constraint Creator');

  await expectPostgresError(
    createRestaurant(creator.id, { name: '   ' }),
    '23514',
  );

  await expectPostgresError(
    createRestaurant(creator.id, { name: ' Untrimmed Name ' }),
    '23514',
  );

  await expectPostgresError(
    createRestaurant(creator.id, { status: 'closed' }),
    '23514',
  );

  await expectPostgresError(
    pool.query(
      `
        INSERT INTO public.restaurants (
          name,
          status,
          created_by_user_id
        )
        VALUES (NULL, 'active', $1)
      `,
      [creator.id],
    ),
    '23502',
  );
});

test('enforces membership role, status, required fields, and lifecycle timestamps', async () => {
  const owner = await createUser('Membership Constraint Owner');
  const member = await createUser('Membership Constraint Member');

  const { restaurant } = await createRestaurantWithOwner(owner);

  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: member.id,
      role: 'manager',
      createdByUserId: owner.id,
    }),
    '23514',
  );

  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: member.id,
      role: 'staff',
      status: 'disabled',
      createdByUserId: owner.id,
    }),
    '23514',
  );

  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: member.id,
      role: 'owner',
      status: 'pending',
      createdByUserId: owner.id,
    }),
    '23514',
  );

  await expectPostgresError(
    pool.query(
      `
        INSERT INTO public.restaurant_memberships (
          restaurant_id,
          user_id,
          role,
          status,
          created_by_user_id
        )
        VALUES ($1, $2, NULL, 'active', $3)
      `,
      [restaurant.id, member.id, owner.id],
    ),
    '23502',
  );

  const membership = await createMembership({
    restaurantId: restaurant.id,
    userId: member.id,
    role: 'staff',
    status: 'pending',
    createdByUserId: owner.id,
  });

  assert.equal(membership.activated_at, null);
  assert.equal(membership.suspended_at, null);
  assert.equal(membership.revoked_at, null);
  assert.ok(membership.created_at instanceof Date);
  assert.ok(membership.updated_at instanceof Date);
});

test('allows at most one active Owner membership per restaurant', async () => {
  const firstOwner = await createUser('First Restaurant Owner');
  const secondOwner = await createUser('Second Restaurant Owner');

  const { restaurant } = await createRestaurantWithOwner(firstOwner);

  await expectPostgresError(
    createMembership({
      restaurantId: restaurant.id,
      userId: secondOwner.id,
      role: 'owner',
      status: 'active',
      createdByUserId: firstOwner.id,
    }),
    '23505',
  );
});

test('restricts deletion of restaurants and users referenced by memberships', async () => {
  const owner = await createUser('Deletion Test Owner');
  const member = await createUser('Deletion Test Member');

  const { restaurant } = await createRestaurantWithOwner(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: member.id,
    role: 'staff',
    status: 'active',
    createdByUserId: owner.id,
  });

  // restaurant_memberships.restaurant_id
  await expectPostgresError(
    pool.query(
      'DELETE FROM public.restaurants WHERE id = $1',
      [restaurant.id],
    ),
    '23001',
  );

  // restaurants.created_by_user_id and membership creator references.
  await expectPostgresError(
    pool.query(
      'DELETE FROM public.users WHERE id = $1',
      [owner.id],
    ),
    '23001',
  );

  // restaurant_memberships.user_id
  await expectPostgresError(
    pool.query(
      'DELETE FROM public.users WHERE id = $1',
      [member.id],
    ),
    '23001',
  );
});

test('automatically updates updated_at on restaurant and membership changes', async () => {
  const owner = await createUser('Timestamp Test Owner');
  const staff = await createUser('Timestamp Test Staff');

  const { restaurant } = await createRestaurantWithOwner(owner);

  const membership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    role: 'staff',
    status: 'active',
    createdByUserId: owner.id,
  });

  await new Promise((resolve) => setTimeout(resolve, 30));

  const restaurantUpdate = await pool.query(
    `
      UPDATE public.restaurants
      SET name = $2
      WHERE id = $1
      RETURNING updated_at
    `,
    [restaurant.id, 'Updated Restaurant Name'],
  );

  assert.ok(
    restaurantUpdate.rows[0].updated_at > restaurant.updated_at,
  );

  await new Promise((resolve) => setTimeout(resolve, 30));

  const membershipUpdate = await pool.query(
    `
      UPDATE public.restaurant_memberships
      SET
        status = 'suspended',
        suspended_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING updated_at, suspended_at
    `,
    [membership.id],
  );

  assert.ok(
    membershipUpdate.rows[0].updated_at > membership.updated_at,
  );

  assert.ok(membershipUpdate.rows[0].suspended_at instanceof Date);
});
test('rejects changes to immutable restaurant and membership creator fields', async () => {
  const owner = await createUser('Immutable Provenance Owner');
  const staff = await createUser('Immutable Provenance Staff');
  const replacementCreator = await createUser('Replacement Creator');

  const { restaurant } = await createRestaurantWithOwner(owner);

  const membership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    role: 'staff',
    status: 'active',
    createdByUserId: owner.id,
  });

  // The original creator of a restaurant cannot be replaced.
  await expectPostgresError(
    pool.query(
      `
        UPDATE public.restaurants
        SET created_by_user_id = $2
        WHERE id = $1
      `,
      [restaurant.id, replacementCreator.id],
    ),
    '23514',
  );

  // The original creator of a membership cannot be replaced either.
  await expectPostgresError(
    pool.query(
      `
        UPDATE public.restaurant_memberships
        SET created_by_user_id = $2
        WHERE id = $1
      `,
      [membership.id, replacementCreator.id],
    ),
    '23514',
  );

  const restaurantResult = await pool.query(
    `
      SELECT created_by_user_id
      FROM public.restaurants
      WHERE id = $1
    `,
    [restaurant.id],
  );

  const membershipResult = await pool.query(
    `
      SELECT created_by_user_id
      FROM public.restaurant_memberships
      WHERE id = $1
    `,
    [membership.id],
  );

  assert.equal(restaurantResult.rows[0].created_by_user_id, owner.id);
  assert.equal(membershipResult.rows[0].created_by_user_id, owner.id);
});