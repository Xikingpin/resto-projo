import app from '../src/app.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';

import { env } from '../src/config/env.js';
import pool from '../src/database/pool.js';
import { registerUser } from '../src/modules/auth/auth.service.js';

const TEST_PASSWORD = 'correct horse battery staple 123';
const MISSING_RESTAURANT_ID = '00000000-0000-4000-8000-000000000000';

async function requestApi(path, options = {}) {
  const {
    method = 'GET',
    body,
    cookie,
    csrfToken,
    headers = {},
  } = options;

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const { port } = server.address();

  try {
    const requestHeaders = {
      connection: 'close',
      ...headers,
    };

    if (body !== undefined) {
      requestHeaders['content-type'] = 'application/json';
    }

    if (cookie) {
      requestHeaders.cookie = cookie;
    }

    if (csrfToken) {
      requestHeaders['x-csrf-token'] = csrfToken;
    }

    const response = await fetch(
      `http://127.0.0.1:${port}${path}`,
      {
        method,
        headers: requestHeaders,
        body: body === undefined
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
      },
    );

    const responseText = await response.text();
    const setCookie = response.headers.get('set-cookie');

    return {
      status: response.status,
      body: responseText ? JSON.parse(responseText) : null,
      setCookie,
      cookie: setCookie
        ? setCookie.split(';', 1)[0]
        : null,
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

async function createAuthenticatedUser(label) {
  const email = `${randomUUID()}@example.test`;

  const user = await registerUser({
    name: label,
    email,
    password: TEST_PASSWORD,
  });

  const login = await requestApi('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email,
      password: TEST_PASSWORD,
    },
  });

  assert.equal(
    login.status,
    200,
    'Test user must successfully establish an authenticated session.',
  );

  assert.ok(login.cookie, 'Login must return a session cookie.');
  assert.match(login.body.data.csrf_token, /^[a-f0-9]{64}$/);

  return {
    user,
    cookie: login.cookie,
    csrfToken: login.body.data.csrf_token,
  };
}

async function createRestaurantAs(auth, name) {
  const result = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: { name },
    cookie: auth.cookie,
    csrfToken: auth.csrfToken,
  });

  assert.equal(
    result.status,
    201,
    `Restaurant creation failed: ${JSON.stringify(result.body)}`,
  );

  return result.body.data.restaurant;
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

// Refuse to run these destructive fixtures outside the isolated test DB.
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
        AS memberships_exists,
      to_regclass('public.user_sessions') IS NOT NULL
        AS sessions_exists
  `);

  assert.equal(rows[0].database, 'resto_projo_test');
  assert.equal(rows[0].database_user, 'resto_projo_app');
  assert.equal(rows[0].restaurants_exists, true);
  assert.equal(rows[0].memberships_exists, true);
  assert.equal(rows[0].sessions_exists, true);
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

test('rejects unauthenticated requests to all five restaurant endpoints', async () => {
  const restaurantPath = `/api/v1/restaurants/${MISSING_RESTAURANT_ID}`;

  const requests = [
    {
      path: '/api/v1/restaurants',
      method: 'GET',
    },
    {
      path: '/api/v1/restaurants',
      method: 'POST',
      body: { name: 'Unauthenticated Restaurant' },
    },
    {
      path: restaurantPath,
      method: 'GET',
    },
    {
      path: restaurantPath,
      method: 'PATCH',
      body: { name: 'Unauthenticated Update' },
    },
    {
      path: restaurantPath,
      method: 'DELETE',
    },
  ];

  for (const request of requests) {
    const response = await requestApi(request.path, request);

    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'UNAUTHENTICATED');
    assert.equal(
      response.body.error.message,
      'Authentication is required.',
    );
  }
});

test('requires CSRF tokens for restaurant creation, update, and archival', async () => {
  const owner = await createAuthenticatedUser('CSRF Test Owner');
  const restaurant = await createRestaurantAs(
    owner,
    'CSRF Protected Restaurant',
  );

  const creation = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: { name: 'Missing CSRF Creation' },
    cookie: owner.cookie,
  });

  const update = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: 'Missing CSRF Update' },
      cookie: owner.cookie,
    },
  );

  const deletion = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'DELETE',
      cookie: owner.cookie,
    },
  );

  for (const response of [creation, update, deletion]) {
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_TOKEN_INVALID');
  }

  const { rows } = await pool.query(
    'SELECT status, name FROM public.restaurants WHERE id = $1',
    [restaurant.id],
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[0].name, 'CSRF Protected Restaurant');
});

test('creates a restaurant for the authenticated user and rejects client-supplied ownership', async () => {
  const owner = await createAuthenticatedUser('HTTP Creation Owner');
  const otherUser = await createAuthenticatedUser('HTTP Forged Owner');

  const forgedRequests = [
    {
      name: 'Forged User ID Restaurant',
      userId: otherUser.user.id,
    },
    {
      name: 'Forged Creator Restaurant',
      created_by_user_id: otherUser.user.id,
    },
    {
      name: 'Forged Role Restaurant',
      role: 'owner',
    },
    {
      name: 'Forged Status Restaurant',
      status: 'active',
    },
  ];

  for (const body of forgedRequests) {
    const response = await requestApi('/api/v1/restaurants', {
      method: 'POST',
      body,
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  }

  const result = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: { name: 'HTTP Created Restaurant' },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(result.status, 201);
  assert.deepEqual(Object.keys(result.body), ['data']);

  const restaurant = result.body.data.restaurant;

  assert.equal(restaurant.name, 'HTTP Created Restaurant');
  assert.equal(restaurant.status, 'active');
  assert.equal(restaurant.membership_role, 'owner');

  assert.equal(Object.hasOwn(restaurant, 'created_by_user_id'), false);
  assert.equal(Object.hasOwn(restaurant, 'owner_id'), false);
  assert.equal(Object.hasOwn(restaurant, 'password_hash'), false);

  const { rows } = await pool.query(
    `
      SELECT
        r.created_by_user_id,
        membership.user_id,
        membership.role,
        membership.status,
        membership.created_by_user_id AS membership_creator
      FROM public.restaurants AS r
      INNER JOIN public.restaurant_memberships AS membership
        ON membership.restaurant_id = r.id
      WHERE r.id = $1
    `,
    [restaurant.id],
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].created_by_user_id, owner.user.id);
  assert.equal(rows[0].user_id, owner.user.id);
  assert.equal(rows[0].role, 'owner');
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[0].membership_creator, owner.user.id);
});

test('lists only active restaurants with active memberships for the authenticated user', async () => {
  const alice = await createAuthenticatedUser('HTTP List Alice');
  const bob = await createAuthenticatedUser('HTTP List Bob');
  const charlie = await createAuthenticatedUser('HTTP List Charlie');

  const aliceRestaurant = await createRestaurantAs(
    alice,
    'Alice Active Restaurant',
  );

  const bobRestaurant = await createRestaurantAs(
    bob,
    'Bob Active Restaurant',
  );

  const suspendedRestaurant = await createRestaurantAs(
    alice,
    'Alice Suspended Restaurant',
  );

  const archivedRestaurant = await createRestaurantAs(
    alice,
    'Alice Archived Restaurant',
  );

  await createMembership({
    restaurantId: aliceRestaurant.id,
    userId: bob.user.id,
    createdByUserId: alice.user.id,
    role: 'staff',
    status: 'active',
  });

  await createMembership({
    restaurantId: aliceRestaurant.id,
    userId: charlie.user.id,
    createdByUserId: alice.user.id,
    role: 'staff',
    status: 'pending',
  });

  await pool.query(
    "UPDATE public.restaurants SET status = 'suspended' WHERE id = $1",
    [suspendedRestaurant.id],
  );

  await pool.query(
    "UPDATE public.restaurants SET status = 'archived' WHERE id = $1",
    [archivedRestaurant.id],
  );

  const aliceList = await requestApi('/api/v1/restaurants', {
    cookie: alice.cookie,
  });

  assert.equal(aliceList.status, 200);
  assert.equal(aliceList.body.data.restaurants.length, 1);
  assert.equal(
    aliceList.body.data.restaurants[0].id,
    aliceRestaurant.id,
  );

  const bobList = await requestApi('/api/v1/restaurants', {
    cookie: bob.cookie,
  });

  assert.equal(bobList.status, 200);
  assert.equal(bobList.body.data.restaurants.length, 2);

  const bobRestaurantIds = bobList.body.data.restaurants.map(
    (restaurant) => restaurant.id,
  );

  assert.ok(bobRestaurantIds.includes(aliceRestaurant.id));
  assert.ok(bobRestaurantIds.includes(bobRestaurant.id));

  const charlieList = await requestApi('/api/v1/restaurants', {
    cookie: charlie.cookie,
  });

  assert.equal(charlieList.status, 200);
  assert.deepEqual(charlieList.body.data.restaurants, []);
});

test('retrieves authorized restaurants and hides inaccessible or nonexistent records', async () => {
  const owner = await createAuthenticatedUser('HTTP Detail Owner');
  const staff = await createAuthenticatedUser('HTTP Detail Staff');
  const outsider = await createAuthenticatedUser('HTTP Detail Outsider');

  const restaurant = await createRestaurantAs(
    owner,
    'HTTP Detail Restaurant',
  );

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
    status: 'active',
  });

  const ownerResult = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    { cookie: owner.cookie },
  );

  assert.equal(ownerResult.status, 200);
  assert.equal(ownerResult.body.data.restaurant.id, restaurant.id);
  assert.equal(ownerResult.body.data.restaurant.membership_role, 'owner');

  const staffResult = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    { cookie: staff.cookie },
  );

  assert.equal(staffResult.status, 200);
  assert.equal(staffResult.body.data.restaurant.membership_role, 'staff');

  const outsiderResult = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    { cookie: outsider.cookie },
  );

  const missingResult = await requestApi(
    `/api/v1/restaurants/${MISSING_RESTAURANT_ID}`,
    { cookie: outsider.cookie },
  );

  assert.equal(outsiderResult.status, 404);
  assert.equal(missingResult.status, 404);
  assert.deepEqual(outsiderResult.body, missingResult.body);
  assert.equal(
    outsiderResult.body.error.code,
    'RESTAURANT_NOT_FOUND',
  );

  const invalidId = await requestApi(
    '/api/v1/restaurants/not-a-uuid',
    { cookie: owner.cookie },
  );

  assert.equal(invalidId.status, 400);
  assert.equal(invalidId.body.error.code, 'VALIDATION_ERROR');
});

test('updates restaurant names for Owners and Administrators but denies Staff and outsiders', async () => {
  const owner = await createAuthenticatedUser('HTTP Update Owner');
  const administrator = await createAuthenticatedUser('HTTP Update Administrator');
  const staff = await createAuthenticatedUser('HTTP Update Staff');
  const outsider = await createAuthenticatedUser('HTTP Update Outsider');

  const restaurant = await createRestaurantAs(
    owner,
    'HTTP Original Name',
  );

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.user.id,
    createdByUserId: owner.user.id,
    role: 'administrator',
    status: 'active',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
    status: 'active',
  });

  const ownerUpdate = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: 'HTTP Updated By Owner' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(ownerUpdate.status, 200);
  assert.equal(
    ownerUpdate.body.data.restaurant.name,
    'HTTP Updated By Owner',
  );
  assert.equal(
    ownerUpdate.body.data.restaurant.membership_role,
    'owner',
  );

  const administratorUpdate = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: 'HTTP Updated By Administrator' },
      cookie: administrator.cookie,
      csrfToken: administrator.csrfToken,
    },
  );

  assert.equal(administratorUpdate.status, 200);
  assert.equal(
    administratorUpdate.body.data.restaurant.name,
    'HTTP Updated By Administrator',
  );
  assert.equal(
    administratorUpdate.body.data.restaurant.membership_role,
    'administrator',
  );

  const staffUpdate = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: 'Unauthorized Staff Update' },
      cookie: staff.cookie,
      csrfToken: staff.csrfToken,
    },
  );

  const outsiderUpdate = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: 'Unauthorized Outsider Update' },
      cookie: outsider.cookie,
      csrfToken: outsider.csrfToken,
    },
  );

  assert.equal(staffUpdate.status, 404);
  assert.equal(outsiderUpdate.status, 404);

  const invalidUpdate = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: {
        name: 'Forged Lifecycle Update',
        status: 'archived',
      },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(invalidUpdate.status, 400);
  assert.equal(invalidUpdate.body.error.code, 'VALIDATION_ERROR');

  const invalidName = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'PATCH',
      body: { name: '   ' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(invalidName.status, 400);

  const invalidId = await requestApi(
    '/api/v1/restaurants/not-a-uuid',
    {
      method: 'PATCH',
      body: { name: 'Invalid ID Update' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(invalidId.status, 400);
});

test('archives only for the Owner while retaining restaurant and membership records', async () => {
  const owner = await createAuthenticatedUser('HTTP Archive Owner');
  const administrator = await createAuthenticatedUser('HTTP Archive Administrator');
  const staff = await createAuthenticatedUser('HTTP Archive Staff');
  const outsider = await createAuthenticatedUser('HTTP Archive Outsider');

  const restaurant = await createRestaurantAs(
    owner,
    'HTTP Restaurant To Archive',
  );

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.user.id,
    createdByUserId: owner.user.id,
    role: 'administrator',
    status: 'active',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
    status: 'active',
  });

  for (const user of [administrator, staff, outsider]) {
    const response = await requestApi(
      `/api/v1/restaurants/${restaurant.id}`,
      {
        method: 'DELETE',
        cookie: user.cookie,
        csrfToken: user.csrfToken,
      },
    );

    assert.equal(response.status, 404);
    assert.equal(
      response.body.error.code,
      'RESTAURANT_NOT_FOUND',
    );
  }

  const missingCsrf = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'DELETE',
      cookie: owner.cookie,
    },
  );

  assert.equal(missingCsrf.status, 403);
  assert.equal(missingCsrf.body.error.code, 'CSRF_TOKEN_INVALID');

  const archived = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'DELETE',
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(archived.status, 200);
  assert.equal(archived.body.data.restaurant.status, 'archived');
  assert.equal(archived.body.data.restaurant.id, restaurant.id);

  const restaurantRows = await pool.query(
    'SELECT id, status FROM public.restaurants WHERE id = $1',
    [restaurant.id],
  );

  assert.equal(restaurantRows.rowCount, 1);
  assert.equal(restaurantRows.rows[0].status, 'archived');

  const membershipRows = await pool.query(
    `
      SELECT user_id, role, status
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
    `,
    [restaurant.id],
  );

  assert.equal(membershipRows.rowCount, 3);

  const ownerMembership = membershipRows.rows.find(
    (membership) => membership.user_id === owner.user.id,
  );

  assert.ok(ownerMembership);
  assert.equal(ownerMembership.role, 'owner');
  assert.equal(ownerMembership.status, 'active');

  const detailAfterArchive = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    { cookie: owner.cookie },
  );

  assert.equal(detailAfterArchive.status, 404);

  const listAfterArchive = await requestApi(
    '/api/v1/restaurants',
    { cookie: owner.cookie },
  );

  assert.equal(listAfterArchive.status, 200);
  assert.deepEqual(listAfterArchive.body.data.restaurants, []);

  const secondArchive = await requestApi(
    `/api/v1/restaurants/${restaurant.id}`,
    {
      method: 'DELETE',
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  assert.equal(secondArchive.status, 404);
});

test('validates malformed restaurant request bodies and route identifiers', async () => {
  const owner = await createAuthenticatedUser('HTTP Validation Owner');

  const emptyCreation = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: {},
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(emptyCreation.status, 400);
  assert.equal(emptyCreation.body.error.code, 'VALIDATION_ERROR');

  const emptyNameCreation = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: { name: '   ' },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(emptyNameCreation.status, 400);

  const extraFieldCreation = await requestApi('/api/v1/restaurants', {
    method: 'POST',
    body: {
      name: 'Unexpected Field Restaurant',
      owner_id: owner.user.id,
    },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(extraFieldCreation.status, 400);

  const invalidGet = await requestApi(
    '/api/v1/restaurants/not-a-uuid',
    { cookie: owner.cookie },
  );

  const invalidPatch = await requestApi(
    '/api/v1/restaurants/not-a-uuid',
    {
      method: 'PATCH',
      body: { name: 'Invalid Identifier' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  const invalidDelete = await requestApi(
    '/api/v1/restaurants/not-a-uuid',
    {
      method: 'DELETE',
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    },
  );

  for (const response of [invalidGet, invalidPatch, invalidDelete]) {
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  }
});