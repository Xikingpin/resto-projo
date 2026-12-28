import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import pool from '../src/database/pool.js';
import { registerDatabaseTestHooks } from './helpers/database.js';

import {
  createRestaurantWithOwner,
} from '../src/modules/restaurants/restaurants.repository.js';

import {
  listAccessibleMemberships,
  findAccessibleMembership,
} from '../src/modules/memberships/memberships.repository.js';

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
    name: `Membership Read Test ${randomUUID()}`,
    userId: owner.id,
  });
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

registerDatabaseTestHooks();

test('Owner can list all memberships and lifecycle states within the restaurant', async () => {
  const owner = await createUser('Membership List Owner');
  const administrator = await createUser('Membership List Administrator');
  const activeStaff = await createUser('Membership List Active Staff');
  const suspendedStaff = await createUser('Membership List Suspended Staff');
  const revokedStaff = await createUser('Membership List Revoked Staff');

  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const administratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: activeStaff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: suspendedStaff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'suspended',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: revokedStaff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'revoked',
  });

  const memberships = await listAccessibleMemberships(
    restaurant.id,
    owner.id,
  );

  assert.ok(Array.isArray(memberships));
  assert.equal(memberships.length, 5);

  const byId = new Map(
    memberships.map((membership) => [
      membership.id,
      membership,
    ]),
  );

  assert.equal(
    byId.get(ownerMembership.id)?.role,
    'owner',
  );

  assert.equal(
    byId.get(administratorMembership.id)?.role,
    'administrator',
  );

  assert.equal(
    memberships.find(
      (membership) => membership.user.id === suspendedStaff.id,
    )?.status,
    'suspended',
  );

  assert.equal(
    memberships.find(
      (membership) => membership.user.id === revokedStaff.id,
    )?.status,
    'revoked',
  );

  const activeStaffMembership = memberships.find(
    (membership) => membership.user.id === activeStaff.id,
  );

  assert.ok(activeStaffMembership);
  assert.equal(activeStaffMembership.role, 'staff');
  assert.equal(activeStaffMembership.status, 'active');

  assert.equal(
    Object.hasOwn(activeStaffMembership, 'created_by_user_id'),
    false,
  );

  assert.equal(
    Object.hasOwn(activeStaffMembership.user, 'password_hash'),
    false,
  );

  assert.deepEqual(
    Object.keys(activeStaffMembership.user).sort(),
    ['email', 'id', 'name'],
  );
});

test('Owner roster results do not include memberships from another restaurant', async () => {
  const firstOwner = await createUser('First Restaurant Read Owner');
  const secondOwner = await createUser('Second Restaurant Read Owner');
  const secondStaff = await createUser('Second Restaurant Read Staff');

  const first = await createRestaurant(firstOwner);
  const second = await createRestaurant(secondOwner);

  await createMembership({
    restaurantId: second.restaurant.id,
    userId: secondStaff.id,
    createdByUserId: secondOwner.id,
    role: 'staff',
  });

  const memberships = await listAccessibleMemberships(
    first.restaurant.id,
    firstOwner.id,
  );

  assert.ok(Array.isArray(memberships));
  assert.equal(memberships.length, 1);
  assert.equal(memberships[0].user.id, firstOwner.id);
  assert.equal(
    memberships.some(
      (membership) => membership.user.id === secondStaff.id,
    ),
    false,
  );
});

test('Administrator can list Staff memberships but cannot see Owner or Administrator memberships', async () => {
  const owner = await createUser('Administrator Roster Owner');
  const administrator = await createUser('Administrator Roster Actor');
  const secondAdministrator = await createUser('Second Administrator Roster Target');
  const activeStaff = await createUser('Administrator Visible Active Staff');
  const suspendedStaff = await createUser('Administrator Visible Suspended Staff');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: secondAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: activeStaff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: suspendedStaff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'suspended',
  });

  const memberships = await listAccessibleMemberships(
    restaurant.id,
    administrator.id,
  );

  assert.ok(Array.isArray(memberships));
  assert.equal(memberships.length, 2);

  assert.deepEqual(
    memberships.map((membership) => membership.role),
    ['staff', 'staff'],
  );

  assert.deepEqual(
    memberships.map((membership) => membership.user.id).sort(),
    [activeStaff.id, suspendedStaff.id].sort(),
  );

  assert.equal(
    memberships.some(
      (membership) => membership.user.id === owner.id,
    ),
    false,
  );

  assert.equal(
    memberships.some(
      (membership) => membership.user.id === secondAdministrator.id,
    ),
    false,
  );
});

test('Authorized Administrator receives an empty list when no Staff memberships exist', async () => {
  const owner = await createUser('Empty Staff Roster Owner');
  const administrator = await createUser('Empty Staff Roster Administrator');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const memberships = await listAccessibleMemberships(
    restaurant.id,
    administrator.id,
  );

  assert.deepEqual(memberships, []);
});

test('Staff and unrelated users cannot list memberships', async () => {
  const owner = await createUser('Roster Access Owner');
  const staff = await createUser('Roster Access Staff');
  const outsider = await createUser('Roster Access Outsider');
  const suspendedAdministrator = await createUser('Suspended Roster Administrator');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  await createMembership({
    restaurantId: restaurant.id,
    userId: suspendedAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
    status: 'suspended',
  });

  assert.equal(
    await listAccessibleMemberships(restaurant.id, staff.id),
    null,
  );

  assert.equal(
    await listAccessibleMemberships(restaurant.id, outsider.id),
    null,
  );

  assert.equal(
    await listAccessibleMemberships(
      restaurant.id,
      suspendedAdministrator.id,
    ),
    null,
  );
});

test('Owner can retrieve the Owner membership and other memberships', async () => {
  const owner = await createUser('Membership Detail Owner');
  const staff = await createUser('Membership Detail Staff');

  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const retrievedOwner = await findAccessibleMembership(
    restaurant.id,
    ownerMembership.id,
    owner.id,
  );

  const retrievedStaff = await findAccessibleMembership(
    restaurant.id,
    staffMembership.id,
    owner.id,
  );

  assert.equal(retrievedOwner?.id, ownerMembership.id);
  assert.equal(retrievedOwner?.role, 'owner');
  assert.equal(retrievedOwner?.user.id, owner.id);

  assert.equal(retrievedStaff?.id, staffMembership.id);
  assert.equal(retrievedStaff?.role, 'staff');
  assert.equal(retrievedStaff?.user.id, staff.id);
});

test('Administrator can retrieve Staff but cannot retrieve Owner or Administrator memberships', async () => {
  const owner = await createUser('Membership Detail Policy Owner');
  const administrator = await createUser('Membership Detail Policy Administrator');
  const secondAdministrator = await createUser('Membership Detail Other Administrator');
  const staff = await createUser('Membership Detail Policy Staff');

  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const administratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const secondAdministratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: secondAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const visibleStaff = await findAccessibleMembership(
    restaurant.id,
    staffMembership.id,
    administrator.id,
  );

  const hiddenOwner = await findAccessibleMembership(
    restaurant.id,
    ownerMembership.id,
    administrator.id,
  );

  const hiddenAdministrator = await findAccessibleMembership(
    restaurant.id,
    secondAdministratorMembership.id,
    administrator.id,
  );

  assert.equal(visibleStaff?.id, staffMembership.id);
  assert.equal(visibleStaff?.user.id, staff.id);

  assert.equal(hiddenOwner, null);
  assert.equal(hiddenAdministrator, null);

  // The Administrator's own membership is also outside the Staff-only
  // management roster, even though the caller holds that membership.
  assert.equal(
    await findAccessibleMembership(
      restaurant.id,
      administratorMembership.id,
      administrator.id,
    ),
    null,
  );
});

test('Membership retrieval hides nonexistent and cross-restaurant membership IDs', async () => {
  const firstOwner = await createUser('Membership Retrieval First Owner');
  const secondOwner = await createUser('Membership Retrieval Second Owner');
  const secondStaff = await createUser('Membership Retrieval Second Staff');

  const first = await createRestaurant(firstOwner);
  const second = await createRestaurant(secondOwner);

  const foreignMembership = await createMembership({
    restaurantId: second.restaurant.id,
    userId: secondStaff.id,
    createdByUserId: secondOwner.id,
    role: 'staff',
  });

  assert.equal(
    await findAccessibleMembership(
      first.restaurant.id,
      foreignMembership.id,
      firstOwner.id,
    ),
    null,
  );

  assert.equal(
    await findAccessibleMembership(
      first.restaurant.id,
      randomUUID(),
      firstOwner.id,
    ),
    null,
  );

  assert.equal(
    await findAccessibleMembership(
      randomUUID(),
      foreignMembership.id,
      firstOwner.id,
    ),
    null,
  );
});

test('Membership reads are unavailable when the restaurant is suspended or archived', async () => {
  const owner = await createUser('Inactive Membership Restaurant Owner');

  const { restaurant, membership } = await createRestaurant(owner);

  await pool.query(
    `
      UPDATE public.restaurants
      SET status = 'suspended'
      WHERE id = $1
    `,
    [restaurant.id],
  );

  assert.equal(
    await listAccessibleMemberships(restaurant.id, owner.id),
    null,
  );

  assert.equal(
    await findAccessibleMembership(
      restaurant.id,
      membership.id,
      owner.id,
    ),
    null,
  );

  await pool.query(
    `
      UPDATE public.restaurants
      SET status = 'archived'
      WHERE id = $1
    `,
    [restaurant.id],
  );

  assert.equal(
    await listAccessibleMemberships(restaurant.id, owner.id),
    null,
  );

  assert.equal(
    await findAccessibleMembership(
      restaurant.id,
      membership.id,
      owner.id,
    ),
    null,
  );
});
