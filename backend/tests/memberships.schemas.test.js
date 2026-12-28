import assert from 'node:assert/strict';
import test from 'node:test';

import {
  membershipListParamsSchema,
  membershipItemParamsSchema,
  createMembershipSchema,
  updateMembershipRoleSchema,
  membershipActionBodySchema,
} from '../src/modules/memberships/memberships.schemas.js';

const restaurantId = '11111111-1111-4111-8111-111111111111';
const membershipId = '22222222-2222-4222-8222-222222222222';

test('membership list parameters accept a valid restaurant UUID', () => {
  const result = membershipListParamsSchema.safeParse({
    restaurantId,
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, { restaurantId });
});

test('membership list parameters reject malformed UUIDs and unknown fields', () => {
  assert.equal(
    membershipListParamsSchema.safeParse({
      restaurantId: 'not-a-uuid',
    }).success,
    false,
  );

  assert.equal(
    membershipListParamsSchema.safeParse({
      restaurantId,
      membershipId,
    }).success,
    false,
  );
});

test('membership item parameters require both valid UUIDs', () => {
  const result = membershipItemParamsSchema.safeParse({
    restaurantId,
    membershipId,
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    restaurantId,
    membershipId,
  });
});

test('membership item parameters reject malformed and unexpected fields', () => {
  assert.equal(
    membershipItemParamsSchema.safeParse({
      restaurantId,
      membershipId: 'invalid',
    }).success,
    false,
  );

  assert.equal(
    membershipItemParamsSchema.safeParse({
      restaurantId,
      membershipId,
      userId: '33333333-3333-4333-8333-333333333333',
    }).success,
    false,
  );
});

test('membership creation normalizes email and accepts Staff', () => {
  const result = createMembershipSchema.safeParse({
    email: '  Staff.Member@Example.COM  ',
    role: 'staff',
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    email: 'staff.member@example.com',
    role: 'staff',
  });
});

test('membership creation accepts Administrator', () => {
  const result = createMembershipSchema.safeParse({
    email: 'admin@example.com',
    role: 'administrator',
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    email: 'admin@example.com',
    role: 'administrator',
  });
});

test('membership creation rejects invalid email, missing fields, and Owner assignment', () => {
  const invalidPayloads = [
    { email: 'not-an-email', role: 'staff' },
    { email: 'admin@example.com', role: 'owner' },
    { email: 'admin@example.com' },
    { role: 'staff' },
    {
      email: 'admin@example.com',
      role: 'staff',
      userId: '33333333-3333-4333-8333-333333333333',
    },
  ];

  for (const payload of invalidPayloads) {
    assert.equal(
      createMembershipSchema.safeParse(payload).success,
      false,
      `Expected invalid payload: ${JSON.stringify(payload)}`,
    );
  }
});

test('membership role updates accept only Administrator or Staff', () => {
  assert.deepEqual(
    updateMembershipRoleSchema.parse({ role: 'administrator' }),
    { role: 'administrator' },
  );

  assert.deepEqual(
    updateMembershipRoleSchema.parse({ role: 'staff' }),
    { role: 'staff' },
  );
});

test('membership role updates reject Owner, missing role, and unknown fields', () => {
  const invalidPayloads = [
    { role: 'owner' },
    {},
    { role: 'staff', status: 'suspended' },
    {
      role: 'administrator',
      userId: '33333333-3333-4333-8333-333333333333',
    },
  ];

  for (const payload of invalidPayloads) {
    assert.equal(
      updateMembershipRoleSchema.safeParse(payload).success,
      false,
    );
  }
});

test('membership lifecycle actions accept an omitted or empty body', () => {
  assert.deepEqual(membershipActionBodySchema.parse(undefined), {});
  assert.deepEqual(membershipActionBodySchema.parse({}), {});
});

test('membership lifecycle actions reject caller-supplied state and metadata', () => {
  const invalidPayloads = [
    { status: 'active' },
    { role: 'administrator' },
    { actorUserId: '33333333-3333-4333-8333-333333333333' },
    { reason: 'caller supplied metadata' },
  ];

  for (const payload of invalidPayloads) {
    assert.equal(
      membershipActionBodySchema.safeParse(payload).success,
      false,
    );
  }
});
