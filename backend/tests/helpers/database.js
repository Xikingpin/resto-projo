import assert from 'node:assert/strict';
import {
  after,
  before,
  beforeEach,
} from 'node:test';

import { env } from '../../src/config/env.js';
import pool from '../../src/database/pool.js';
import {
  clearTestDatabaseUsingMigrator,
  createTestMigrationDatabasePool,
} from './migration-database.js';

const TEST_DATABASE_NAME = 'resto_projo_test';
const TEST_DATABASE_USER = 'resto_projo_app';

async function assertTestDatabaseConnection() {
  assert.equal(
    env.nodeEnv,
    'test',
    'Database integration tests require NODE_ENV=test.',
  );

  assert.equal(
    env.database.name,
    TEST_DATABASE_NAME,
    'Database integration tests require the isolated test database.',
  );

  const { rows } = await pool.query(`
    SELECT
      current_database() AS database,
      current_user AS database_user
  `);

  assert.equal(
    rows[0]?.database,
    TEST_DATABASE_NAME,
    'The active PostgreSQL connection is not using the isolated test database.',
  );

  assert.equal(
    rows[0]?.database_user,
    TEST_DATABASE_USER,
    'The active PostgreSQL connection is not using the application test role.',
  );
}

async function verifyTestDatabaseSchema() {
  await assertTestDatabaseConnection();

  const { rows } = await pool.query(`
    SELECT
      to_regclass('public.restaurant_memberships') IS NOT NULL
        AS memberships_exists,
      to_regclass('public.restaurants') IS NOT NULL
        AS restaurants_exists,
      to_regclass('public.user_sessions') IS NOT NULL
        AS sessions_exists,
      to_regclass('public.users') IS NOT NULL
        AS users_exists,
      to_regclass('public.auth_rate_limits') IS NOT NULL
        AS rate_limits_exists,
      to_regclass('public.restaurant_membership_audit_events')
        IS NOT NULL AS audit_events_exists
  `);

  assert.equal(rows[0]?.memberships_exists, true);
  assert.equal(rows[0]?.restaurants_exists, true);
  assert.equal(rows[0]?.sessions_exists, true);
  assert.equal(rows[0]?.users_exists, true);
  assert.equal(rows[0]?.rate_limits_exists, true);
  assert.equal(rows[0]?.audit_events_exists, true);
}

export async function clearTestDatabase() {
  // Verify the application-side test connection first. The destructive
  // cleanup itself is performed only by the separately authenticated
  // and database-identity-verified migration role.
  await assertTestDatabaseConnection();

  const migrationPool = createTestMigrationDatabasePool();

  try {
    return await clearTestDatabaseUsingMigrator(migrationPool);
  } finally {
    await migrationPool.end();
  }
}

export function registerDatabaseTestHooks() {
  before(async () => {
    await verifyTestDatabaseSchema();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  after(async () => {
    try {
      if (
        env.nodeEnv === 'test'
        && env.database.name === TEST_DATABASE_NAME
      ) {
        await clearTestDatabase();
      }
    } finally {
      await pool.end();
    }
  });
}
