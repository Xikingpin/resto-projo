import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import pool from '../src/database/pool.js';
import { registerDatabaseTestHooks } from './helpers/database.js';

import {
  createRestaurantWithOwner,
} from '../src/modules/restaurants/restaurants.repository.js';

import {
  createAccessibleMembership,
  updateAccessibleMembershipRole,
  suspendAccessibleMembership,
  reactivateAccessibleMembership,
  revokeAccessibleMembership,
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
    name: `Membership Mutation Test ${randomUUID()}`,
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

async function findMembership(membershipId) {
  const { rows } = await pool.query(
    `
      SELECT
        id,
        restaurant_id,
        user_id,
        role,
        status,
        created_by_user_id,
        created_at,
        updated_at,
        activated_at,
        suspended_at,
        revoked_at
      FROM public.restaurant_memberships
      WHERE id = $1
    `,
    [membershipId],
  );

  return rows[0] ?? null;
}

async function getAuditEvents(membershipId) {
  const { rows } = await pool.query(
    `
      SELECT
        actor_user_id,
        actor_role,
        event_type,
        before_role,
        after_role,
        before_status,
        after_status,
        request_id,
        occurred_at
      FROM public.restaurant_membership_audit_events
      WHERE membership_id = $1
      ORDER BY occurred_at ASC, id ASC
    `,
    [membershipId],
  );

  return rows;
}

function success(result) {
  assert.equal(result.outcome, 'success');
  assert.ok(result.membership);
  return result.membership;
}

registerDatabaseTestHooks();

test('Owner adds an existing user as Administrator with an audit event', async () => {
  const owner = await createUser('Mutation Add Owner');
  const targetUser = await createUser('Mutation Added Administrator');
  const { restaurant } = await createRestaurant(owner);
  const requestId = randomUUID();

  const result = await createAccessibleMembership({
    restaurantId: restaurant.id,
    actorUserId: owner.id,
    email: ` ${targetUser.email.toUpperCase()} `,
    role: 'administrator',
    requestId,
  });

  const membership = success(result);

  assert.equal(membership.restaurant_id, restaurant.id);
  assert.equal(membership.role, 'administrator');
  assert.equal(membership.status, 'active');
  assert.equal(membership.user.id, targetUser.id);
  assert.equal(membership.user.email, targetUser.email);
  assert.ok(membership.activated_at instanceof Date);

  const events = await getAuditEvents(membership.id);

  assert.equal(events.length, 1);
  assert.equal(events[0].actor_user_id, owner.id);
  assert.equal(events[0].actor_role, 'owner');
  assert.equal(events[0].event_type, 'membership.added');
  assert.equal(events[0].before_role, null);
  assert.equal(events[0].after_role, 'administrator');
  assert.equal(events[0].before_status, null);
  assert.equal(events[0].after_status, 'active');
  assert.equal(events[0].request_id, requestId);
});

test('Administrator can add Staff but cannot add an Administrator', async () => {
  const owner = await createUser('Administrator Add Policy Owner');
  const administrator = await createUser('Administrator Add Actor');
  const staff = await createUser('Administrator Add Staff');
  const prohibitedAdministrator = await createUser('Prohibited Administrator Target');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const result = await createAccessibleMembership({
    restaurantId: restaurant.id,
    actorUserId: administrator.id,
    email: staff.email,
    role: 'staff',
    requestId: randomUUID(),
  });

  const membership = success(result);

  assert.equal(membership.role, 'staff');
  assert.equal(membership.user.id, staff.id);

  const denied = await createAccessibleMembership({
    restaurantId: restaurant.id,
    actorUserId: administrator.id,
    email: prohibitedAdministrator.email,
    role: 'administrator',
    requestId: randomUUID(),
  });

  assert.equal(denied.outcome, 'not_found');

  const { rows } = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
        AND user_id = $2
    `,
    [restaurant.id, prohibitedAdministrator.id],
  );

  assert.equal(rows[0].count, 0);
  assert.equal((await getAuditEvents(membership.id)).length, 1);
});

test('Adding a nonexistent account is concealed as not found', async () => {
  const owner = await createUser('Unknown Membership Target Owner');
  const { restaurant } = await createRestaurant(owner);

  const result = await createAccessibleMembership({
    restaurantId: restaurant.id,
    actorUserId: owner.id,
    email: `${randomUUID()}@example.test`,
    role: 'staff',
    requestId: randomUUID(),
  });

  assert.equal(result.outcome, 'not_found');

  const { rows } = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_membership_audit_events
    `,
  );

  assert.equal(rows[0].count, 0);
});

test('Duplicate membership insertion is rejected by the database unique constraint', async () => {
  const owner = await createUser('Duplicate Add Owner');
  const staff = await createUser('Duplicate Add Staff');
  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  await assert.rejects(
    createAccessibleMembership({
      restaurantId: restaurant.id,
      actorUserId: owner.id,
      email: staff.email,
      role: 'staff',
      requestId: randomUUID(),
    }),
    (error) => {
      assert.equal(error.code, '23505');
      return true;
    },
  );

  const { rows } = await pool.query(
    `
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_membership_audit_events
    `,
  );

  assert.equal(rows[0].count, 0);
});

test('Owner can promote Staff to Administrator and demote Administrator to Staff', async () => {
  const owner = await createUser('Role Change Owner');
  const staff = await createUser('Role Change Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const firstRequestId = randomUUID();

  const promoted = success(
    await updateAccessibleMembershipRole({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      role: 'administrator',
      requestId: firstRequestId,
    }),
  );

  assert.equal(promoted.role, 'administrator');
  assert.equal(promoted.status, 'active');

  const secondRequestId = randomUUID();

  const demoted = success(
    await updateAccessibleMembershipRole({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      role: 'staff',
      requestId: secondRequestId,
    }),
  );

  assert.equal(demoted.role, 'staff');
  assert.equal(demoted.status, 'active');

  const events = await getAuditEvents(target.id);

  assert.equal(events.length, 2);
  assert.equal(events[0].event_type, 'membership.role_changed');
  assert.equal(events[0].actor_role, 'owner');
  assert.equal(events[0].before_role, 'staff');
  assert.equal(events[0].after_role, 'administrator');
  assert.equal(events[0].request_id, firstRequestId);

  assert.equal(events[1].event_type, 'membership.role_changed');
  assert.equal(events[1].before_role, 'administrator');
  assert.equal(events[1].after_role, 'staff');
  assert.equal(events[1].request_id, secondRequestId);
});

test('Administrator cannot change a Staff role or manage an Administrator membership', async () => {
  const owner = await createUser('Role Policy Owner');
  const administrator = await createUser('Role Policy Administrator');
  const staff = await createUser('Role Policy Staff');
  const secondAdministrator = await createUser('Role Policy Second Administrator');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const administratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: secondAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const staffRoleChange = await updateAccessibleMembershipRole({
    restaurantId: restaurant.id,
    membershipId: staffMembership.id,
    actorUserId: administrator.id,
    role: 'administrator',
    requestId: randomUUID(),
  });

  const administratorRoleChange = await updateAccessibleMembershipRole({
    restaurantId: restaurant.id,
    membershipId: administratorMembership.id,
    actorUserId: administrator.id,
    role: 'staff',
    requestId: randomUUID(),
  });

  assert.equal(staffRoleChange.outcome, 'not_found');
  assert.equal(administratorRoleChange.outcome, 'not_found');

  const unchangedStaff = await findMembership(staffMembership.id);
  const unchangedAdministrator = await findMembership(administratorMembership.id);

  assert.equal(unchangedStaff.role, 'staff');
  assert.equal(unchangedAdministrator.role, 'administrator');

  assert.equal((await getAuditEvents(staffMembership.id)).length, 0);
  assert.equal((await getAuditEvents(administratorMembership.id)).length, 0);
});

test('Owner membership cannot be changed, suspended, or revoked through these operations', async () => {
  const owner = await createUser('Immutable Owner Membership Actor');
  const { restaurant, membership: ownerMembership } =
    await createRestaurant(owner);

  const roleChange = await updateAccessibleMembershipRole({
    restaurantId: restaurant.id,
    membershipId: ownerMembership.id,
    actorUserId: owner.id,
    role: 'staff',
    requestId: randomUUID(),
  });

  const suspension = await suspendAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: ownerMembership.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  const revocation = await revokeAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: ownerMembership.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(roleChange.outcome, 'not_found');
  assert.equal(suspension.outcome, 'not_found');
  assert.equal(revocation.outcome, 'not_found');

  const unchangedOwner = await findMembership(ownerMembership.id);

  assert.equal(unchangedOwner.role, 'owner');
  assert.equal(unchangedOwner.status, 'active');
  assert.equal((await getAuditEvents(ownerMembership.id)).length, 0);
});

test('Suspend, reactivate, and revoke preserve lifecycle timestamps and append valid audit events', async () => {
  const owner = await createUser('Lifecycle Owner');
  const staff = await createUser('Lifecycle Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const suspended = success(
    await suspendAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(suspended.status, 'suspended');
  assert.ok(suspended.suspended_at instanceof Date);

  const firstReactivation = success(
    await reactivateAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(firstReactivation.status, 'active');
  assert.ok(firstReactivation.activated_at instanceof Date);
  assert.ok(firstReactivation.suspended_at instanceof Date);

  const revoked = success(
    await revokeAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(revoked.status, 'revoked');
  assert.ok(revoked.revoked_at instanceof Date);

  const secondReactivation = success(
    await reactivateAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(secondReactivation.status, 'active');
  assert.ok(secondReactivation.activated_at instanceof Date);
  assert.ok(secondReactivation.suspended_at instanceof Date);
  assert.ok(secondReactivation.revoked_at instanceof Date);

  const events = await getAuditEvents(target.id);

  assert.equal(events.length, 4);

  assert.deepEqual(
    events.map((event) => event.event_type),
    [
      'membership.suspended',
      'membership.reactivated',
      'membership.revoked',
      'membership.reactivated',
    ],
  );

  assert.equal(events[0].before_status, 'active');
  assert.equal(events[0].after_status, 'suspended');

  assert.equal(events[1].before_status, 'suspended');
  assert.equal(events[1].after_status, 'active');

  assert.equal(events[2].before_status, 'active');
  assert.equal(events[2].after_status, 'revoked');

  assert.equal(events[3].before_status, 'revoked');
  assert.equal(events[3].after_status, 'active');

  assert.ok(events.every((event) => event.actor_role === 'owner'));
});

test('database rejects role changes during revoked membership reactivation audit events', async () => {
  const owner = await createUser('Reactivation Audit Constraint Owner');
  const staff = await createUser('Reactivation Audit Constraint Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const revoked = success(
    await revokeAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(revoked.status, 'revoked');

  async function insertReactivationAuditEvent(afterRole) {
    return pool.query(
      `
        INSERT INTO public.restaurant_membership_audit_events (
          membership_id,
          actor_user_id,
          actor_role,
          event_type,
          before_role,
          after_role,
          before_status,
          after_status,
          request_id
        )
        VALUES ($1, $2, 'owner', 'membership.reactivated',
                'staff', $3, 'revoked', 'active', $4)
        RETURNING id
      `,
      [
        target.id,
        owner.id,
        afterRole,
        randomUUID(),
      ],
    );
  }

  await assert.rejects(
    insertReactivationAuditEvent('administrator'),
    (error) => {
      assert.equal(error.code, '23514');
      assert.equal(
        error.constraint,
        'restaurant_membership_audit_reactivated_transition',
      );

      return true;
    },
  );

  // The real repository operation reactivates the membership without
  // changing its role and appends the valid audit event.
  const reactivated = success(
    await reactivateAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(reactivated.status, 'active');
  assert.equal(reactivated.role, 'staff');

  const events = await getAuditEvents(target.id);

  assert.equal(events.length, 2);
  assert.equal(events[0].event_type, 'membership.revoked');
  assert.equal(events[1].event_type, 'membership.reactivated');
  assert.equal(events[1].before_status, 'revoked');
  assert.equal(events[1].after_status, 'active');
  assert.equal(events[1].before_role, 'staff');
  assert.equal(events[1].after_role, 'staff');
});

test('Administrator can suspend, reactivate, and revoke Staff only', async () => {
  const owner = await createUser('Administrator Lifecycle Owner');
  const administrator = await createUser('Administrator Lifecycle Actor');
  const staff = await createUser('Administrator Lifecycle Staff');
  const otherAdministrator = await createUser('Administrator Lifecycle Other Administrator');

  const { restaurant } = await createRestaurant(owner);

  await createMembership({
    restaurantId: restaurant.id,
    userId: administrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const staffMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
  });

  const administratorMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: otherAdministrator.id,
    createdByUserId: owner.id,
    role: 'administrator',
  });

  const suspended = success(
    await suspendAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: staffMembership.id,
      actorUserId: administrator.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(suspended.status, 'suspended');

  const reactivated = success(
    await reactivateAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: staffMembership.id,
      actorUserId: administrator.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(reactivated.status, 'active');

  const revoked = success(
    await revokeAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: staffMembership.id,
      actorUserId: administrator.id,
      requestId: randomUUID(),
    }),
  );

  assert.equal(revoked.status, 'revoked');

  const prohibited = await suspendAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: administratorMembership.id,
    actorUserId: administrator.id,
    requestId: randomUUID(),
  });

  assert.equal(prohibited.outcome, 'not_found');

  const staffEvents = await getAuditEvents(staffMembership.id);
  const administratorEvents = await getAuditEvents(administratorMembership.id);

  assert.equal(staffEvents.length, 3);
  assert.ok(staffEvents.every((event) => event.actor_role === 'administrator'));
  assert.equal(administratorEvents.length, 0);
});

test('Invalid lifecycle transitions return conflict without inserting audit events', async () => {
  const owner = await createUser('Invalid Transition Owner');
  const staff = await createUser('Invalid Transition Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const alreadyActiveReactivation = await reactivateAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(alreadyActiveReactivation.outcome, 'conflict');

  const suspended = await suspendAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  success(suspended);

  const repeatedSuspension = await suspendAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(repeatedSuspension.outcome, 'conflict');

  const reactivated = await reactivateAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  success(reactivated);

  const revoked = await revokeAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  success(revoked);

  const repeatedRevocation = await revokeAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: target.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(repeatedRevocation.outcome, 'conflict');

  const events = await getAuditEvents(target.id);
  assert.equal(events.length, 3);
});

test('Pending memberships cannot be reactivated, suspended, or revoked through these actions', async () => {
  const owner = await createUser('Pending Transition Owner');
  const pendingUser = await createUser('Pending Transition User');
  const { restaurant } = await createRestaurant(owner);

  const pendingMembership = await createMembership({
    restaurantId: restaurant.id,
    userId: pendingUser.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'pending',
  });

  const suspension = await suspendAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: pendingMembership.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  const reactivation = await reactivateAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: pendingMembership.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  const revocation = await revokeAccessibleMembership({
    restaurantId: restaurant.id,
    membershipId: pendingMembership.id,
    actorUserId: owner.id,
    requestId: randomUUID(),
  });

  assert.equal(suspension.outcome, 'conflict');
  assert.equal(reactivation.outcome, 'conflict');
  assert.equal(revocation.outcome, 'conflict');

  const unchanged = await findMembership(pendingMembership.id);

  assert.equal(unchanged.status, 'pending');
  assert.equal((await getAuditEvents(pendingMembership.id)).length, 0);
});

test('Inactive actors and cross-restaurant mutation targets are concealed', async () => {
  const firstOwner = await createUser('Mutation First Owner');
  const secondOwner = await createUser('Mutation Second Owner');
  const secondStaff = await createUser('Mutation Second Staff');
  const firstAdministrator = await createUser('Mutation First Administrator');

  const first = await createRestaurant(firstOwner);
  const second = await createRestaurant(secondOwner);

  const firstAdministratorMembership = await createMembership({
    restaurantId: first.restaurant.id,
    userId: firstAdministrator.id,
    createdByUserId: firstOwner.id,
    role: 'administrator',
  });

  const foreignMembership = await createMembership({
    restaurantId: second.restaurant.id,
    userId: secondStaff.id,
    createdByUserId: secondOwner.id,
    role: 'staff',
  });

  const crossRestaurantResult = await suspendAccessibleMembership({
    restaurantId: first.restaurant.id,
    membershipId: foreignMembership.id,
    actorUserId: firstOwner.id,
    requestId: randomUUID(),
  });

  assert.equal(crossRestaurantResult.outcome, 'not_found');

  // The database correctly forbids suspending an Owner. Use an
  // Administrator membership to verify inactive-actor authorization.
  await pool.query(
    `
      UPDATE public.restaurant_memberships
      SET
        status = 'suspended',
        suspended_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND restaurant_id = $2
    `,
    [
      firstAdministratorMembership.id,
      first.restaurant.id,
    ],
  );

  const inactiveActorResult = await createAccessibleMembership({
    restaurantId: first.restaurant.id,
    actorUserId: firstAdministrator.id,
    email: `${randomUUID()}@example.test`,
    role: 'staff',
    requestId: randomUUID(),
  });

  assert.equal(inactiveActorResult.outcome, 'not_found');

  const unchangedForeignMembership = await findMembership(foreignMembership.id);
  assert.equal(unchangedForeignMembership.status, 'active');

  const suspendedAdministrator = await findMembership(
    firstAdministratorMembership.id,
  );

  assert.equal(suspendedAdministrator.role, 'administrator');
  assert.equal(suspendedAdministrator.status, 'suspended');

  const unchangedOwner = await findMembership(first.membership.id);
  assert.equal(unchangedOwner.role, 'owner');
  assert.equal(unchangedOwner.status, 'active');

  assert.equal((await getAuditEvents(foreignMembership.id)).length, 0);
  assert.equal((await getAuditEvents(firstAdministratorMembership.id)).length, 0);
});

test('Audit insertion failure rolls back the membership mutation', async () => {
  const owner = await createUser('Audit Rollback Owner');
  const staff = await createUser('Audit Rollback Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const originalConnect = pool.connect;
  let auditInsertAttempted = false;
  let rollbackObserved = false;

  pool.connect = async (...args) => {
    const client = await originalConnect.apply(pool, args);

    return {
      query: async (...queryArgs) => {
        const statement = typeof queryArgs[0] === 'string'
          ? queryArgs[0]
          : queryArgs[0]?.text ?? '';

        if (/^\s*INSERT\s+INTO\s+public\.restaurant_membership_audit_events\b/i.test(statement)) {
          auditInsertAttempted = true;

          const error = new Error('Sensitive simulated audit insertion failure.');
          error.code = '23514';
          throw error;
        }

        if (/^\s*ROLLBACK\s*$/i.test(statement)) {
          rollbackObserved = true;
        }

        return client.query(...queryArgs);
      },

      release: (error) => client.release(error),
    };
  };

  try {
    await assert.rejects(
      suspendAccessibleMembership({
        restaurantId: restaurant.id,
        membershipId: target.id,
        actorUserId: owner.id,
        requestId: randomUUID(),
      }),
      (error) => {
        assert.equal(error.code, '23514');
        assert.equal(
          error.message,
          'Sensitive simulated audit insertion failure.',
        );
        return true;
      },
    );
  } finally {
    pool.connect = originalConnect;
  }

  assert.equal(auditInsertAttempted, true);
  assert.equal(rollbackObserved, true);

  const unchanged = await findMembership(target.id);
  assert.equal(unchanged.status, 'active');

  const events = await getAuditEvents(target.id);
  assert.equal(events.length, 0);
});

test('Concurrent duplicate lifecycle requests serialize and create one audit event', async () => {
  const owner = await createUser('Concurrent Lifecycle Owner');
  const staff = await createUser('Concurrent Lifecycle Staff');
  const { restaurant } = await createRestaurant(owner);

  const target = await createMembership({
    restaurantId: restaurant.id,
    userId: staff.id,
    createdByUserId: owner.id,
    role: 'staff',
    status: 'active',
  });

  const results = await Promise.all([
    suspendAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
    suspendAccessibleMembership({
      restaurantId: restaurant.id,
      membershipId: target.id,
      actorUserId: owner.id,
      requestId: randomUUID(),
    }),
  ]);

  const outcomes = results
    .map((result) => result.outcome)
    .sort();

  assert.deepEqual(outcomes, ['conflict', 'success']);

  const membership = await findMembership(target.id);

  assert.equal(membership.status, 'suspended');

  const events = await getAuditEvents(target.id);

  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, 'membership.suspended');
  assert.equal(events[0].before_status, 'active');
  assert.equal(events[0].after_status, 'suspended');
});
