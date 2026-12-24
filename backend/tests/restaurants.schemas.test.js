import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createRestaurantSchema,
  updateRestaurantSchema,
  restaurantIdParamsSchema,
} from '../src/modules/restaurants/restaurants.schemas.js';

const VALID_RESTAURANT_NAME = 'Acacia Kitchen';
const VALID_RESTAURANT_ID = '123e4567-e89b-42d3-a456-426614174000';

test('accepts a valid restaurant creation request', () => {
  const result = createRestaurantSchema.safeParse({
    name: VALID_RESTAURANT_NAME,
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    name: VALID_RESTAURANT_NAME,
  });
});

test('trims leading and trailing whitespace from restaurant names', () => {
  const result = createRestaurantSchema.safeParse({
    name: '  Acacia Kitchen  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.name, VALID_RESTAURANT_NAME);
});

test('rejects missing restaurant names', () => {
  const result = createRestaurantSchema.safeParse({});

  assert.equal(result.success, false);
});

test('rejects empty and whitespace-only restaurant names', () => {
  for (const name of ['', ' ', '   ', '\t', '\n']) {
    const result = createRestaurantSchema.safeParse({ name });

    assert.equal(result.success, false, `Expected rejection for ${JSON.stringify(name)}`);
  }
});

test('rejects non-string restaurant names', () => {
  for (const name of [null, 123, true, [], {}]) {
    const result = createRestaurantSchema.safeParse({ name });

    assert.equal(result.success, false);
  }
});

test('rejects client-supplied ownership and lifecycle fields during creation', () => {
  const forbiddenFields = [
    'id',
    'created_by_user_id',
    'owner_id',
    'user_id',
    'status',
    'role',
    'membership_status',
  ];

  for (const field of forbiddenFields) {
    const result = createRestaurantSchema.safeParse({
      name: VALID_RESTAURANT_NAME,
      [field]: 'client-supplied-value',
    });

    assert.equal(
      result.success,
      false,
      `Expected rejection of client-supplied ${field}`,
    );
  }
});

test('accepts a valid restaurant update request', () => {
  const result = updateRestaurantSchema.safeParse({
    name: 'Updated Acacia Kitchen',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.name, 'Updated Acacia Kitchen');
});

test('trims the restaurant name during updates', () => {
  const result = updateRestaurantSchema.safeParse({
    name: '  Updated Acacia Kitchen  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.name, 'Updated Acacia Kitchen');
});

test('rejects missing restaurant update fields', () => {
  const result = updateRestaurantSchema.safeParse({});

  assert.equal(result.success, false);
});

test('rejects empty restaurant names during updates', () => {
  const result = updateRestaurantSchema.safeParse({
    name: '   ',
  });

  assert.equal(result.success, false);
});

test('rejects ownership and lifecycle changes during ordinary updates', () => {
  const forbiddenFields = [
    'id',
    'created_by_user_id',
    'owner_id',
    'user_id',
    'status',
    'role',
    'membership_status',
  ];

  for (const field of forbiddenFields) {
    const result = updateRestaurantSchema.safeParse({
      name: VALID_RESTAURANT_NAME,
      [field]: 'client-supplied-value',
    });

    assert.equal(
      result.success,
      false,
      `Expected rejection of client-supplied ${field}`,
    );
  }
});

test('accepts a valid restaurant UUID route parameter', () => {
  const result = restaurantIdParamsSchema.safeParse({
    id: VALID_RESTAURANT_ID,
  });

  assert.equal(result.success, true);
  assert.equal(result.data.id, VALID_RESTAURANT_ID);
});

test('rejects malformed restaurant UUID route parameters', () => {
  for (const id of [
    '',
    'not-a-uuid',
    '123',
    null,
    123,
  ]) {
    const result = restaurantIdParamsSchema.safeParse({ id });

    assert.equal(result.success, false);
  }
});

test('rejects unexpected restaurant route parameter fields', () => {
  const result = restaurantIdParamsSchema.safeParse({
    id: VALID_RESTAURANT_ID,
    userId: '123e4567-e89b-42d3-a456-426614174000',
  });

  assert.equal(result.success, false);
});