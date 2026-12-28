import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import pool from '../src/database/pool.js';
import { registerDatabaseTestHooks } from './helpers/database.js';

import {
  createRestaurantWithOwner,
} from '../src/modules/restaurants/restaurants.repository.js';

import {
  MembershipServiceError,
  listMemberships,
  getMembership,
  createMembership,
  updateMembershipRole,
  suspendMembership,
  reactivateMembership,
  revokeMembership,
} from '../src/modules/memberships/memberships.service.js';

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

async function createRestaurant(owner) {
  return createRestaurantWithOwner({
    name: `Membership Service Test ${randomUUID()}`,
    userId: owner.id,
  });
}

async function createMembershipFixture({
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

async function getAuditEvents(membershipId) {
  const { rows } = await pool.query(
    `
      SELECT
        event_type,
        actor_role,
        before_role,
        after_role,
        before_status,
        after_status
      FROM public.restaurant_membership_audit_events
      WHERE membership_id = $1
      ORDER BY occurred_at ASC, id ASC
    `,
    [membershipId],
  );

  return rows;
}

function assertMembershipNotFound(error) {
  assert.ok(error instanceof MembershipServiceError);
  assert.equal(error.status, 404);
  assert.equal(error.code, 'MEMBERSHIP_NOT_FOUND');
  assert.equal(
    error.message,
    'The requested restaurant or membership was not found.',
  );

  return true;
}

function assertMembershipConflict(error) {
  assert.ok(error instanceof MembershipServiceError);
  assert.equal(error.status, 409);
  assert.equal(error.code, 'MEMBERSHIP_CONFLICT');

  return true;
}

registerDatabaseTestHooks();

test('Owner can list and retrieve memberships through the service', async () => {
  const owner = await createUser('Service Read Owner');
  const staff = await createUser('Service Read Staff');

  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const staffMembership = await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
  });

  const memberships = await listMemberships(
    restaurant.id,
    owner.id,
  );

  assert.equal(memberships.length, 2);

  const retrieved = await getMembership(
    restaurant.id,
    staffMembership.id,
    owner.id,
  );

  assert.equal(retrieved.id, staffMembership.id);
  assert.equal(retrieved.user.id, staff.id);

  const retrievedOwner = await getMembership(
    restaurant.id,
    ownerMembership.id,
    owner.id,
  );

  assert.equal(retrievedOwner.role, 'owner');
});

test('Administrator service reads remain restricted to Staff memberships', async () => {
  const owner = await createUser('Service Administrator Owner');
  const administrator = await createUser('Service Administrator Actor');
  const secondAdministrator = await createUser('Service Second Administrator');
  const staff = await createUser('Service Administrator Visible Staff');

  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const secondAdministratorMembership = await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: secondAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const staffMembership = await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const memberships = await listMemberships(
    restaurant.id,
    administrator.id,
  );

  assert.equal(memberships.length, 1);
  assert.equal(memberships[0].role, 'staff');

  assert.equal(
    (await getMembership(
      restaurant.id,
      staffMembership.id,
      administrator.id,
    )).id,
    staffMembership.id,
  );

  await assert.rejects(
    getMembership(
      restaurant.id,
      ownerMembership.id,
      administrator.id,
    ),
    assertMembershipNotFound,
  );

  await assert.rejects(
    getMembership(
      restaurant.id,
      secondAdministratorMembership.id,
      administrator.id,
    ),
    assertMembershipNotFound,
  );
});

test('Unauthorized roster listing is returned as a safe not-found service error', async () => {
  const owner = await createUser('Service Unauthorized Owner');
  const outsider = await createUser('Service Unauthorized Outsider');
  const { restaurant } = await createRestaurant(owner);

  await assert.rejects(
    listMemberships(restaurant.id, outsider.id),
    assertMembershipNotFound,
  );

  await assert.rejects(
    listMemberships(randomUUID(), owner.id),
    assertMembershipNotFound,
  );
});

test('Missing and cross-restaurant membership retrievals share one not-found error', async () => {
  const firstOwner = await createUser('Service First Owner');
  const secondOwner = await createUser('Service Second Owner');
  const secondStaff = await createUser('Service Second Staff');

  const first = await createRestaurant(firstOwner);
  const second = await createRestaurant(secondOwner);

  const foreignMembership = await createMembershipFixture({
    restaurantId: second.restaurant.id,
    userId: secondStaff.id,
    createdByUserId: secondOwner.id,
  });

  await assert.rejects(
    getMembership(
      first.restaurant.id,
      foreignMembership.id,
      firstOwner.id,
    ),
    assertMembershipNotFound,
  );

  await assert.rejects(
    getMembership(
      first.restaurant.id,
      randomUUID(),
      firstOwner.id,
    ),
    assertMembershipNotFound,
  );
});

test('Owner creates a membership and service returns safe membership fields', async () => {
  const owner = await createUser('Service Create Owner');
  const target = await createUser('Service Created Staff');
  const { restaurant } = await createRestaurant(owner);

  const membership = await createMembership({
    restaurantId: restaurant.id,
    actorUserId: owner.id,
    email: target.email.toUpperCase(),
    role: 'staff',
    requestId: randomUUID(),
  });

  assert.ok(membership.id);
  assert.equal(membership.role, 'staff');
  assert.equal(membership.status, 'active');
  assert.equal(membership.user.id, target.id);
  assert.equal(membership.user.email, target.email);

  assert.equal(Object.hasOwn(membership, 'created_by_user_id'), false);
  assert.equal(Object.hasOwn(membership.user, 'password_hash'), false);

  const events = await getAuditEvents(membership.id);

  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, 'membership.added');
});

test('Creating a membership for an unknown account returns not found', async () => {
  const owner = await createUser('Service Unknown Target Owner');
  const { restaurant } = await createRestaurant(owner);

  await assert.rejects(
    createMembership({
      restaurantId: restaurant.id,
      actorUserId: owner.id,
      email: `${randomUUID()}@example.test`,
      role: 'staff',
      requestId: randomUUID(),
    }),
    assertMembershipNotFound,
  );
});

test('Duplicate membership constraint becomes a safe service conflict', async () => {
  const owner = await createUser('Service Duplicate Owner');
  const staff = await createUser('Service Duplicate Staff');
  const { restaurant } = await createRestaurant(owner);

  await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
  });

  await assert.rejects(
    createMembership({
      restaurantId: restaurant.id,
      actorUserId: owner.id,
      email: staff.email,
      role: 'staff',
      requestId: randomUUID(),
    }),
    (error) => {
      assert.ok(error instanceof MembershipServiceError);
      assert.equal(error.status, 409);
      assert.equal(error.code, 'MEMBERSHIP_CONFLICT');
      assert.equal(
        error.message,
        'The user already has a membership in this restaurant.',
      );
      assert.equal(error.message.includes('23505'), false);
      assert.equal(
        error.message.includes('restaurant_memberships_restaurant_user_unique'),
        false,
      );

      return true;
    },
  );
});

test('Known mutation outcomes are translated into service errors', async () => {
  const owner = await createUser('Service Transition Owner');
  const staff = await createUser('Service Transition Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
  });

  const suspended = await suspendMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(suspended.status, 'suspended');

  await assert.rejects(
    suspendMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
    assertMembershipConflict,
  );

  const reactivated = await reactivateMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(reactivated.status, 'active');

  const revoked = await revokeMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(revoked.status, 'revoked');

  const reactivatedAgain = await reactivateMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(reactivatedAgain.status, 'active');

  const updated = await updateMembershipRole({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    role: 'administrator',
    requestId: randomUUID(),
  });

  assert.equal(updated.role, 'administrator');

  const events = await getAuditEvents(target.id);

  assert.equal(events.length, 5);
});

test('Inactive actor and protected Owner mutations return not found', async () => {
  const owner = await createUser('Service Inactive Owner');
  const administrator = await createUser('Service Inactive Administrator');
  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const administratorMembership = await createMembershipFixture({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  await pool.query(
    `
      UPDATE public.restaurant_memberships
      SET
        status = 'suspended',
        suspended_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `,
    [administratorMembership.id],
  );

  await assert.rejects(
    createMembership({
      restaurantId: restaurant.id,
      actorUserId: administrator.id,
      email: `${randomUUID()}@example.test`,
      role: 'staff',
      requestId: randomUUID(),
    }),
    assertMembershipNotFound,
  );

  await assert.rejects(
    suspendMembership({
      restaurantId: restaurant.id,
      membershipId: ownerMembership.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
    assertMembershipNotFound,
  );
});
