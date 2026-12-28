import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import app from '../src/app.js';
import pool from '../src/database/pool.js';
import { registerUser } from '../src/modules/auth/auth.service.js';
import { registerDatabaseTestHooks } from './helpers/database.js';
import { requestApp } from './helpers/http.js';

const TEST_PASSWORD = 'correct horse battery staple 123';
const MISSING_RESTAURANT_ID = '00000000-0000-4000-8000-000000000000';
const MISSING_MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000001';
const FORGED_REQUEST_ID = 'caller-controlled-request-id';

async function requestApi(path, options = {}) {
  const {
    method = 'GET',
    body,
    cookie,
    csrfToken,
    headers = {},
  } = options;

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

  const requestBody = body === undefined
    ? undefined
    : typeof body === 'string'
      ? body
      : JSON.stringify(body);

  // Use explicit request framing so JSON bodies on DELETE requests are
  // transmitted with Content-Length rather than implicit chunked encoding.
  if (requestBody !== undefined) {
    requestHeaders['content-length'] = String(
      Buffer.byteLength(requestBody),
    );
  }

  const response = await requestApp(app, path, {
    method,
    headers: requestHeaders,
    body: requestBody,
  });

  const responseText = await response.text();
  const setCookie = response.headers.get('set-cookie');

  return {
    status: response.status,
    body: responseText ? JSON.parse(responseText) : null,
    requestId: response.headers.get('x-request-id'),
    setCookie,
    cookie: setCookie
      ? setCookie.split(';', 1)[0]
      : null,
  };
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
    `Test user login failed: ${JSON.stringify(login.body)}`,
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

async function readMembership(membershipId) {
  const { rows } = await pool.query(
    `
      SELECT
        id,
        restaurant_id,
        user_id,
        role,
        status
      FROM public.restaurant_memberships
      WHERE id = $1
    `,
    [membershipId],
  );

  return rows[0] ?? null;
}

async function readAuditEvents(restaurantId, membershipId) {
  const { rows } = await pool.query(
    `
      SELECT
        event.event_type,
        event.actor_user_id,
        event.actor_role,
        event.request_id
      FROM public.restaurant_membership_audit_events AS event
      INNER JOIN public.restaurant_memberships AS membership
        ON membership.id = event.membership_id
      WHERE membership.restaurant_id = $1
        AND membership.id = $2
      ORDER BY event.occurred_at ASC
    `,
    [
      restaurantId,
      membershipId,
    ],
  );

  return rows;
}

function membershipCollectionPath(restaurantId) {
  return `/api/v1/restaurants/${restaurantId}/memberships`;
}

function membershipItemPath(restaurantId, membershipId) {
  return `${membershipCollectionPath(restaurantId)}/${membershipId}`;
}

function assertApiError(response, status, code) {
  assert.equal(
    response.status,
    status,
    `Expected HTTP ${status}; received ${response.status}: ${JSON.stringify(response.body)}`,
  );

  assert.ok(
    response.body,
    `Expected a JSON API error body; received HTTP ${response.status} with request ID ${response.requestId}.`,
  );
  assert.deepEqual(Object.keys(response.body), ['error']);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, 'string');
}

registerDatabaseTestHooks();

test('rejects unauthenticated requests to all seven membership endpoints', async () => {
  const collectionPath = membershipCollectionPath(MISSING_RESTAURANT_ID);
  const itemPath = membershipItemPath(
    MISSING_RESTAURANT_ID,
    MISSING_MEMBERSHIP_ID,
  );

  const requests = [
    {
      path: collectionPath,
      method: 'GET',
    },
    {
      path: collectionPath,
      method: 'POST',
      body: {
        email: 'unauthenticated@example.test',
        role: 'staff',
      },
    },
    {
      path: itemPath,
      method: 'GET',
    },
    {
      path: itemPath,
      method: 'PATCH',
      body: { role: 'staff' },
    },
    {
      path: `${itemPath}/suspend`,
      method: 'POST',
      body: {},
    },
    {
      path: `${itemPath}/reactivate`,
      method: 'POST',
      body: {},
    },
    {
      path: itemPath,
      method: 'DELETE',
    },
  ];

  for (const request of requests) {
    const response = await requestApi(request.path, request);

    assertApiError(response, 401, 'UNAUTHENTICATED');
    assert.equal(
      response.body.error.message,
      'Authentication is required.',
    );
  }
});

test('requires CSRF tokens for every membership mutation without changing data', async () => {
  const owner = await createAuthenticatedUser('Membership CSRF Owner');
  const staff = await createAuthenticatedUser('Membership CSRF Staff');
  const additionalUser = await createAuthenticatedUser('Membership CSRF Addition');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership CSRF Restaurant',
  );

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
  });

  const collectionPath = membershipCollectionPath(restaurant.id);
  const itemPath = membershipItemPath(restaurant.id, staffMembership.id);

  const responses = [
    await requestApi(collectionPath, {
      method: 'POST',
      body: {
        email: additionalUser.user.email,
        role: 'staff',
      },
      cookie: owner.cookie,
    }),
    await requestApi(itemPath, {
      method: 'PATCH',
      body: { role: 'administrator' },
      cookie: owner.cookie,
    }),
    await requestApi(`${itemPath}/suspend`, {
      method: 'POST',
      body: {},
      cookie: owner.cookie,
    }),
    await requestApi(`${itemPath}/reactivate`, {
      method: 'POST',
      body: {},
      cookie: owner.cookie,
    }),
    await requestApi(itemPath, {
      method: 'DELETE',
      cookie: owner.cookie,
    }),
  ];

  for (const response of responses) {
    assertApiError(response, 403, 'CSRF_TOKEN_INVALID');
  }

  const membership = await readMembership(staffMembership.id);

  assert.equal(membership.role, 'staff');
  assert.equal(membership.status, 'active');

  const membershipCount = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
    `,
    [restaurant.id],
  );

  assert.equal(membershipCount.rows[0].count, 2);

  const auditCount = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_membership_audit_events AS event
      INNER JOIN public.restaurant_memberships AS membership
        ON membership.id = event.membership_id
      WHERE membership.restaurant_id = $1
    `,
    [restaurant.id],
  );

  assert.equal(auditCount.rows[0].count, 0);
});

test('Owner completes creation, retrieval, role change, lifecycle actions, and audited revocation', async () => {
  const owner = await createAuthenticatedUser('Membership HTTP Owner');
  const target = await createAuthenticatedUser('Membership HTTP Target');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership HTTP Lifecycle Restaurant',
  );

  const collectionPath = membershipCollectionPath(restaurant.id);

  const created = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: target.user.email,
      role: 'staff',
    },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
    headers: {
      'x-request-id': FORGED_REQUEST_ID,
    },
  });

  assert.equal(
    created.status,
    201,
    `Membership creation failed: ${JSON.stringify(created.body)}`,
  );

  const membership = created.body.data.membership;

  assert.ok(membership.id);
  assert.equal(membership.restaurant_id, restaurant.id);
  assert.equal(membership.role, 'staff');
  assert.equal(membership.status, 'active');
  assert.equal(membership.user.id, target.user.id);
  assert.equal(membership.user.email, target.user.email);
  assert.ok(membership.activated_at);

  assert.deepEqual(
    Object.keys(membership).sort(),
    [
      'activated_at',
      'created_at',
      'id',
      'restaurant_id',
      'revoked_at',
      'role',
      'status',
      'suspended_at',
      'updated_at',
      'user',
    ].sort(),
  );

  assert.deepEqual(
    Object.keys(membership.user).sort(),
    ['email', 'id', 'name'],
  );

  assert.equal(Object.hasOwn(membership, 'password_hash'), false);
  assert.equal(Object.hasOwn(membership, 'created_by_user_id'), false);
  assert.equal(Object.hasOwn(membership.user, 'password_hash'), false);

  assert.ok(created.requestId);
  assert.match(
    created.requestId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
  assert.notEqual(created.requestId, FORGED_REQUEST_ID);

  const itemPath = membershipItemPath(restaurant.id, membership.id);

  const list = await requestApi(collectionPath, {
    cookie: owner.cookie,
  });

  assert.equal(list.status, 200);
  assert.equal(list.body.data.memberships.length, 2);
  assert.ok(
    list.body.data.memberships.some((entry) => entry.id === membership.id),
  );

  const detail = await requestApi(itemPath, {
    cookie: owner.cookie,
  });

  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.membership.id, membership.id);
  assert.equal(detail.body.data.membership.user.email, target.user.email);

  const roleChanged = await requestApi(itemPath, {
    method: 'PATCH',
    body: { role: 'administrator' },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(roleChanged.status, 200);
  assert.equal(roleChanged.body.data.membership.role, 'administrator');
  assert.equal(roleChanged.body.data.membership.status, 'active');

  const suspended = await requestApi(`${itemPath}/suspend`, {
    method: 'POST',
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(suspended.status, 200);
  assert.equal(suspended.body.data.membership.status, 'suspended');
  assert.ok(suspended.body.data.membership.suspended_at);

  const reactivated = await requestApi(`${itemPath}/reactivate`, {
    method: 'POST',
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.data.membership.status, 'active');
  assert.ok(reactivated.body.data.membership.activated_at);

  const revoked = await requestApi(itemPath, {
    method: 'DELETE',
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.data.membership.status, 'revoked');
  assert.ok(revoked.body.data.membership.revoked_at);

  const storedMembership = await readMembership(membership.id);

  assert.equal(storedMembership.status, 'revoked');
  assert.equal(storedMembership.role, 'administrator');

  const auditEvents = await readAuditEvents(restaurant.id, membership.id);

  assert.deepEqual(
    auditEvents.map((event) => event.event_type),
    [
      'membership.added',
      'membership.role_changed',
      'membership.suspended',
      'membership.reactivated',
      'membership.revoked',
    ],
  );

  assert.ok(
    auditEvents.every((event) => event.actor_user_id === owner.user.id),
  );

  assert.ok(
    auditEvents.every((event) => event.actor_role === 'owner'),
  );

  const expectedRequestIds = [
    created.requestId,
    roleChanged.requestId,
    suspended.requestId,
    reactivated.requestId,
    revoked.requestId,
  ].sort();

  const actualRequestIds = auditEvents
    .map((event) => event.request_id)
    .sort();

  assert.deepEqual(actualRequestIds, expectedRequestIds);
});

test('Administrator can manage Staff but cannot manage Owner or Administrator memberships', async () => {
  const owner = await createAuthenticatedUser('Membership Admin Boundary Owner');
  const administrator = await createAuthenticatedUser('Membership Admin Boundary Administrator');
  const otherAdministrator = await createAuthenticatedUser('Membership Admin Boundary Other Administrator');
  const staff = await createAuthenticatedUser('Membership Admin Boundary Staff');
  const additionalStaff = await createAuthenticatedUser('Membership Admin Boundary Additional Staff');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership Administrator Boundary Restaurant',
  );

  const administratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.user.id,
    createdByUserId: owner.user.id,
    role: 'administrator',
  });

  const otherAdministratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: otherAdministrator.user.id,
    createdByUserId: owner.user.id,
    role: 'administrator',
  });

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
  });

  const collectionPath = membershipCollectionPath(restaurant.id);
  const staffItemPath = membershipItemPath(
    restaurant.id,
    staffMembership.id,
  );

  const adminList = await requestApi(collectionPath, {
    cookie: administrator.cookie,
  });

  assert.equal(adminList.status, 200);
  assert.deepEqual(
    adminList.body.data.memberships.map((entry) => entry.id),
    [staffMembership.id],
  );

  const staffDetail = await requestApi(staffItemPath, {
    cookie: administrator.cookie,
  });

  assert.equal(staffDetail.status, 200);
  assert.equal(staffDetail.body.data.membership.role, 'staff');

  const ownerDetail = await requestApi(
    membershipItemPath(restaurant.id, (await pool.query(
      `
        SELECT id
        FROM public.restaurant_memberships
        WHERE restaurant_id = $1
          AND user_id = $2
      `,
      [restaurant.id, owner.user.id],
    )).rows[0].id),
    { cookie: administrator.cookie },
  );

  assertApiError(ownerDetail, 404, 'MEMBERSHIP_NOT_FOUND');

  const administratorDetail = await requestApi(
    membershipItemPath(restaurant.id, otherAdministratorMembership.id),
    { cookie: administrator.cookie },
  );

  assertApiError(administratorDetail, 404, 'MEMBERSHIP_NOT_FOUND');

  const addedStaff = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: additionalStaff.user.email,
      role: 'staff',
    },
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assert.equal(addedStaff.status, 201);
  assert.equal(addedStaff.body.data.membership.role, 'staff');
  assert.equal(addedStaff.body.data.membership.user.id, additionalStaff.user.id);

  const addAdministrator = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: otherAdministrator.user.email,
      role: 'administrator',
    },
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assertApiError(addAdministrator, 404, 'MEMBERSHIP_NOT_FOUND');

  const changeStaffRole = await requestApi(staffItemPath, {
    method: 'PATCH',
    body: { role: 'administrator' },
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assertApiError(changeStaffRole, 404, 'MEMBERSHIP_NOT_FOUND');

  const manageAdministrator = await requestApi(
    `${membershipItemPath(restaurant.id, otherAdministratorMembership.id)}/suspend`,
    {
      method: 'POST',
      cookie: administrator.cookie,
      csrfToken: administrator.csrfToken,
    },
  );

  assertApiError(manageAdministrator, 404, 'MEMBERSHIP_NOT_FOUND');

  const suspended = await requestApi(`${staffItemPath}/suspend`, {
    method: 'POST',
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assert.equal(suspended.status, 200);
  assert.equal(suspended.body.data.membership.status, 'suspended');

  const reactivated = await requestApi(`${staffItemPath}/reactivate`, {
    method: 'POST',
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.data.membership.status, 'active');

  const revoked = await requestApi(staffItemPath, {
    method: 'DELETE',
    cookie: administrator.cookie,
    csrfToken: administrator.csrfToken,
  });

  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.data.membership.status, 'revoked');

  const staffRosterAttempt = await requestApi(collectionPath, {
    cookie: staff.cookie,
  });

  assertApiError(staffRosterAttempt, 404, 'MEMBERSHIP_NOT_FOUND');

  const finalAdminMembership = await readMembership(administratorMembership.id);
  const finalOtherAdminMembership = await readMembership(otherAdministratorMembership.id);

  assert.equal(finalAdminMembership.role, 'administrator');
  assert.equal(finalAdminMembership.status, 'active');
  assert.equal(finalOtherAdminMembership.role, 'administrator');
  assert.equal(finalOtherAdminMembership.status, 'active');
});

test('hides cross-restaurant membership IDs and inactive restaurants', async () => {
  const firstOwner = await createAuthenticatedUser('Membership Tenant First Owner');
  const secondOwner = await createAuthenticatedUser('Membership Tenant Second Owner');
  const secondStaff = await createAuthenticatedUser('Membership Tenant Second Staff');
  const additionalUser = await createAuthenticatedUser('Membership Tenant Addition');

  const firstRestaurant = await createRestaurantAs(
    firstOwner,
    'Membership Tenant First Restaurant',
  );

  const secondRestaurant = await createRestaurantAs(
    secondOwner,
    'Membership Tenant Second Restaurant',
  );

  const foreignMembership = await createMembership({
    restaurantId: secondRestaurant.id,
    userId: secondStaff.user.id,
    createdByUserId: secondOwner.user.id,
    role: 'staff',
  });

  const foreignItemPath = membershipItemPath(
    firstRestaurant.id,
    foreignMembership.id,
  );

  const foreignDetail = await requestApi(foreignItemPath, {
    cookie: firstOwner.cookie,
  });

  assertApiError(foreignDetail, 404, 'MEMBERSHIP_NOT_FOUND');

  const foreignMutation = await requestApi(foreignItemPath, {
    method: 'DELETE',
    cookie: firstOwner.cookie,
    csrfToken: firstOwner.csrfToken,
  });

  assertApiError(foreignMutation, 404, 'MEMBERSHIP_NOT_FOUND');

  const foreignMembershipAfter = await readMembership(foreignMembership.id);

  assert.equal(foreignMembershipAfter.restaurant_id, secondRestaurant.id);
  assert.equal(foreignMembershipAfter.status, 'active');

  await pool.query(
    `
      UPDATE public.restaurants
      SET status = 'suspended'
      WHERE id = $1
    `,
    [firstRestaurant.id],
  );

  const suspendedList = await requestApi(
    membershipCollectionPath(firstRestaurant.id),
    { cookie: firstOwner.cookie },
  );

  assertApiError(suspendedList, 404, 'MEMBERSHIP_NOT_FOUND');

  const suspendedCreate = await requestApi(
    membershipCollectionPath(firstRestaurant.id),
    {
      method: 'POST',
      body: {
        email: additionalUser.user.email,
        role: 'staff',
      },
      cookie: firstOwner.cookie,
      csrfToken: firstOwner.csrfToken,
    },
  );

  assertApiError(suspendedCreate, 404, 'MEMBERSHIP_NOT_FOUND');

  const secondRestaurantList = await requestApi(
    membershipCollectionPath(secondRestaurant.id),
    { cookie: secondOwner.cookie },
  );

  assert.equal(secondRestaurantList.status, 200);
  assert.ok(
    secondRestaurantList.body.data.memberships.some(
      (entry) => entry.id === foreignMembership.id,
    ),
  );
});

test('rejects malformed identifiers, invalid roles, and caller-supplied lifecycle metadata', async () => {
  const owner = await createAuthenticatedUser('Membership Validation Owner');
  const target = await createAuthenticatedUser('Membership Validation Target');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership Validation Restaurant',
  );

  const membership = await createMembership({
    restaurantId: restaurant.id,
    userId: target.user.id,
    createdByUserId: owner.user.id,
    role: 'staff',
  });

  const collectionPath = membershipCollectionPath(restaurant.id);
  const itemPath = membershipItemPath(restaurant.id, membership.id);

  const responses = [
    await requestApi('/api/v1/restaurants/not-a-uuid/memberships', {
      cookie: owner.cookie,
    }),
    await requestApi(membershipItemPath(restaurant.id, 'not-a-uuid'), {
      cookie: owner.cookie,
    }),
    await requestApi(
      membershipItemPath('not-a-uuid', membership.id),
      {
        method: 'PATCH',
        body: { role: 'administrator' },
        cookie: owner.cookie,
        csrfToken: owner.csrfToken,
      },
    ),
    await requestApi(collectionPath, {
      method: 'POST',
      body: {
        email: target.user.email,
        role: 'staff',
        actorUserId: target.user.id,
      },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(collectionPath, {
      method: 'POST',
      body: {
        email: target.user.email,
        role: 'owner',
      },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(collectionPath, {
      method: 'POST',
      body: {
        email: 'invalid-email',
        role: 'staff',
      },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(itemPath, {
      method: 'PATCH',
      body: { role: 'owner' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(itemPath, {
      method: 'PATCH',
      body: {
        role: 'staff',
        status: 'suspended',
      },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(`${itemPath}/suspend`, {
      method: 'POST',
      body: { status: 'suspended' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(`${itemPath}/reactivate`, {
      method: 'POST',
      body: { activated_at: '2026-01-01T00:00:00.000Z' },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
    await requestApi(itemPath, {
      method: 'DELETE',
      body: { requestId: FORGED_REQUEST_ID },
      cookie: owner.cookie,
      csrfToken: owner.csrfToken,
    }),
  ];

  for (let index = 0; index < responses.length; index += 1) {
    const response = responses[index];

    assert.ok(
      response.body,
      `Validation case ${index + 1} returned an empty response body. HTTP status: ${response.status}; request ID: ${response.requestId}`,
    );

    assertApiError(response, 400, 'VALIDATION_ERROR');
  }

  const storedMembership = await readMembership(membership.id);

  assert.equal(storedMembership.role, 'staff');
  assert.equal(storedMembership.status, 'active');
});

test('returns safe not-found and duplicate-conflict responses for membership creation', async () => {
  const owner = await createAuthenticatedUser('Membership Duplicate Owner');
  const target = await createAuthenticatedUser('Membership Duplicate Target');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership Duplicate Restaurant',
  );

  const collectionPath = membershipCollectionPath(restaurant.id);

  const created = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: target.user.email,
      role: 'staff',
    },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assert.equal(created.status, 201);

  const duplicate = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: target.user.email,
      role: 'administrator',
    },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assertApiError(duplicate, 409, 'MEMBERSHIP_CONFLICT');
  assert.equal(
    duplicate.body.error.message,
    'The user already has a membership in this restaurant.',
  );

  const unknownAccount = await requestApi(collectionPath, {
    method: 'POST',
    body: {
      email: `${randomUUID()}@example.test`,
      role: 'staff',
    },
    cookie: owner.cookie,
    csrfToken: owner.csrfToken,
  });

  assertApiError(unknownAccount, 404, 'MEMBERSHIP_NOT_FOUND');
  assert.equal(
    unknownAccount.body.error.message,
    'The requested restaurant or membership was not found.',
  );

  const responseText = JSON.stringify(duplicate.body);

  assert.equal(responseText.includes('restaurant_memberships_restaurant_user_unique'), false);
    assert.equal(responseText.includes('23505'), false);
});

test('unexpected membership database failures use the sanitized HTTP 500 contract', async () => {
  const owner = await createAuthenticatedUser('Membership Internal Error Owner');

  const restaurant = await createRestaurantAs(
    owner,
    'Membership Internal Error Restaurant',
  );

  const originalQuery = pool.query;
  const databaseFailure = new Error('private membership route database marker');

  databaseFailure.code = '08006';
  databaseFailure.detail = 'private membership route database detail';

  pool.query = async (...args) => {
    const statement = typeof args[0] === 'string'
      ? args[0]
      : args[0]?.text ?? '';

    if (statement.includes('FROM public.restaurants AS restaurant')) {
      throw databaseFailure;
    }

    return originalQuery.apply(pool, args);
  };

  try {
    const response = await requestApi(
      membershipCollectionPath(restaurant.id),
      { cookie: owner.cookie },
    );

    assertApiError(response, 500, 'INTERNAL_SERVER_ERROR');
    assert.equal(
      response.body.error.message,
      'An unexpected server error occurred.',
    );

    const responseText = JSON.stringify(response.body);

    assert.equal(responseText.includes('private membership route database marker'), false);
    assert.equal(responseText.includes('private membership route database detail'), false);
    assert.equal(responseText.includes('08006'), false);
  } finally {
    pool.query = originalQuery;
  }
});
