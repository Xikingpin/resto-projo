import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const environmentPath = fileURLToPath(
  new URL('../../.env.migrate', import.meta.url),
);

const EXPECTED_DATABASE = 'resto_projo_test';
const EXPECTED_HOST = '127.0.0.1';
const EXPECTED_PORT =
  process.env.GITHUB_ACTIONS === 'true' ? 5432 : 5433;
const EXPECTED_MIGRATOR_USER = 'resto_projo_migrator';

function readMigrationEnvironment() {
  if (!fs.existsSync(environmentPath)) {
    throw new Error('Test migration environment file is missing.');
  }

  const source = fs.readFileSync(environmentPath, 'utf8');
  const environment = {};

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');

    if (separator < 1) {
      throw new Error('Test migration environment contains an invalid entry.');
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) {
      throw new Error('Test migration environment contains an invalid key.');
    }

    if (Object.hasOwn(environment, key)) {
      throw new Error(`Duplicate test migration environment key: ${key}`);
    }

    environment[key] = value;
  }

  const required = [
    'DB_HOST',
    'DB_PORT',
    'DB_MIGRATOR_USER',
    'DB_MIGRATOR_PASSWORD',
  ];

  for (const name of required) {
    if (!environment[name]) {
      throw new Error(`Missing test migration environment variable: ${name}`);
    }
  }

  if (environment.DB_HOST !== EXPECTED_HOST) {
    throw new Error('Test migration connections require DB_HOST=127.0.0.1.');
  }

  if (environment.DB_PORT !== String(EXPECTED_PORT)) {
    throw new Error('Test migration connections require DB_PORT=5433.');
  }

  if (environment.DB_MIGRATOR_USER !== EXPECTED_MIGRATOR_USER) {
    throw new Error('Test migration connections require the dedicated migrator role.');
  }

  // Deliberately do not read DB_NAME. The local .env.migrate file may
  // normally target a development database. Test cleanup always uses
  // the fixed isolated test database.
  return environment;
}

export function createTestMigrationDatabasePool() {
  const environment = readMigrationEnvironment();

  return new Pool({
    host: EXPECTED_HOST,
    port: EXPECTED_PORT,
    database: EXPECTED_DATABASE,
    user: EXPECTED_MIGRATOR_USER,
    password: environment.DB_MIGRATOR_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
  });
}

export async function assertTestMigrationDatabaseIdentity(queryable) {
  if (!queryable || typeof queryable.query !== 'function') {
    throw new TypeError('A PostgreSQL queryable is required for migration identity verification.');
  }

  const result = await queryable.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      inet_server_port() AS server_port,

      role.rolsuper AS is_superuser,
      role.rolcreatedb AS can_create_database,
      role.rolcreaterole AS can_create_roles,

      (
        SELECT pg_catalog.pg_get_userbyid(relation.relowner)
        FROM pg_catalog.pg_class AS relation
        WHERE relation.oid = pg_catalog.to_regclass(
          'public.restaurant_memberships'
        )
      ) AS memberships_owner
    FROM pg_catalog.pg_roles AS role
    WHERE role.rolname = current_user
  `);

  const state = result.rows[0];

  if (!state) {
    throw new Error('Test migration database identity could not be verified.');
  }
  const applicationRoleResult = await queryable.query(`
    SELECT
      application_role.rolsuper AS application_is_superuser,
      application_role.rolcreatedb AS application_can_create_database,
      application_role.rolcreaterole AS application_can_create_roles,

      pg_catalog.pg_has_role(
        application_role.oid,
        migration_role.oid,
        'MEMBER'
      ) AS application_is_migrator_member,

      pg_catalog.has_schema_privilege(
        application_role.oid,
        'public',
        'CREATE'
      ) AS application_has_public_create

    FROM pg_catalog.pg_roles AS migration_role
    JOIN pg_catalog.pg_roles AS application_role
      ON application_role.rolname = 'resto_projo_app'

    WHERE migration_role.rolname = current_user
  `);

  const applicationRole = applicationRoleResult.rows[0];

  if (!applicationRole) {
    throw new Error('Test application database role could not be verified.');
  }

  if (
    applicationRole.application_is_superuser ||
    applicationRole.application_can_create_database ||
    applicationRole.application_can_create_roles ||
    applicationRole.application_is_migrator_member ||
    applicationRole.application_has_public_create
  ) {
    throw new Error(
      'Test application role has unexpected privileges or migrator membership.',
    );
  }

  if (state.database_name !== EXPECTED_DATABASE) {
    throw new Error('Database identity mismatch. Refusing test cleanup.');
  }

  if (state.database_user !== EXPECTED_MIGRATOR_USER) {
    throw new Error('Database role mismatch. Refusing test cleanup.');
  }

  if (Number(state.server_port) !== EXPECTED_PORT) {
    throw new Error('PostgreSQL port mismatch. Refusing test cleanup.');
  }

  if (
    state.is_superuser ||
    state.can_create_database ||
    state.can_create_roles
  ) {
    throw new Error('Test migrator role has unexpected elevated privileges.');
  }

  if (state.memberships_owner !== EXPECTED_MIGRATOR_USER) {
    throw new Error('Test migrator does not own the membership table.');
  }

  return Object.freeze({
    database: state.database_name,
    user: state.database_user,
    port: Number(state.server_port),
  });
}

/**
 * Clear the isolated backend test database using its dedicated migrator.
 *
 * The audit immutability trigger is disabled only inside this transaction,
 * while audit rows are removed. It is re-enabled and verified before commit.
 * Any failure rolls back both the cleanup and the trigger-state change.
 *
 * @param {import('pg').Pool} pool
 * @returns {Promise<{
 *   rateLimits: number,
 *   auditEvents: number,
 *   memberships: number,
 *   restaurants: number,
 *   sessions: number,
 *   users: number
 * }>}
 */
export async function clearTestDatabaseUsingMigrator(pool) {
  if (!pool || typeof pool.connect !== 'function') {
    throw new TypeError('A PostgreSQL migration pool is required for test cleanup.');
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    // Verify the exact database, connection role and membership-table owner
    // on the same connection that will perform destructive cleanup.
    await assertTestMigrationDatabaseIdentity(client);

    await client.query('BEGIN');
    transactionStarted = true;

    const auditStateResult = await client.query(`
      SELECT
        pg_catalog.pg_get_userbyid(relation.relowner) AS table_owner,
        audit_trigger.tgenabled AS trigger_state,
        audit_trigger.tgname AS trigger_name,

        pg_catalog.pg_get_userbyid(
          trigger_function.proowner
        ) AS trigger_function_owner,

        has_function_privilege(
          'resto_projo_app',
          trigger_function.oid,
          'EXECUTE'
        ) AS app_can_execute_trigger_function,

        has_table_privilege(
          current_user,
          relation.oid,
          'DELETE'
        ) AS migrator_can_delete,

        has_table_privilege(
          'resto_projo_app',
          relation.oid,
          'SELECT'
        ) AS app_can_select,

        has_table_privilege(
          'resto_projo_app',
          relation.oid,
          'INSERT'
        ) AS app_can_insert,

        has_table_privilege(
          'resto_projo_app',
          relation.oid,
          'UPDATE'
        ) AS app_can_update,

        has_table_privilege(
          'resto_projo_app',
          relation.oid,
          'DELETE'
        ) AS app_can_delete,

        has_table_privilege(
          'resto_projo_app',
          relation.oid,
          'TRUNCATE'
        ) AS app_can_truncate,
        has_table_privilege(
  'resto_projo_app',
          relation.oid,
  'REFERENCES'
        ) AS app_can_reference,

        has_table_privilege(
  'resto_projo_app',
          relation.oid,
  'TRIGGER'
        ) AS app_can_create_trigger

      FROM pg_catalog.pg_class AS relation

      LEFT JOIN pg_catalog.pg_trigger AS audit_trigger
        ON audit_trigger.tgrelid = relation.oid
       AND audit_trigger.tgname =
         'restaurant_membership_audit_events_immutable'
       AND NOT audit_trigger.tgisinternal

      LEFT JOIN pg_catalog.pg_proc AS trigger_function
        ON trigger_function.oid = audit_trigger.tgfoid

      WHERE relation.oid = pg_catalog.to_regclass(
        'public.restaurant_membership_audit_events'
      )
        AND relation.relkind = 'r'
    `);

    const auditState = auditStateResult.rows[0];

    if (!auditState) {
      throw new Error(
        'Membership audit table is missing. Refusing backend test cleanup.',
      );
    }

    if (auditState.table_owner !== EXPECTED_MIGRATOR_USER) {
      throw new Error(
        'Test migrator does not own the membership audit table.',
      );
    }

    if (auditState.trigger_name !== 'restaurant_membership_audit_events_immutable') {
      throw new Error(
        'Membership audit immutability trigger is missing.',
      );
    }
    if (auditState.trigger_function_owner !== EXPECTED_MIGRATOR_USER) {
      throw new Error(
        'Test migrator does not own the audit immutability trigger function.',
      );
    }

    if (auditState.app_can_execute_trigger_function) {
      throw new Error(
        'Test application role can execute the audit trigger function.',
      );
    }

    if (auditState.trigger_state !== 'O') {
      throw new Error(
        'Membership audit immutability trigger is not enabled normally.',
      );
    }

    if (!auditState.migrator_can_delete) {
      throw new Error(
        'Test migrator does not have the required audit cleanup privilege.',
      );
    }

    if (
      !auditState.app_can_select ||
      !auditState.app_can_insert ||
      auditState.app_can_update ||
      auditState.app_can_delete ||
      auditState.app_can_truncate ||
      auditState.app_can_reference ||
      auditState.app_can_create_trigger
    ) {
      throw new Error(
        'Backend application-role audit privileges do not match the required SELECT/INSERT-only policy.',
      );
    }

    // The table owner may disable this trigger. The operation is transactional:
    // a later failure restores the trigger state through ROLLBACK.
    await client.query(`
      ALTER TABLE public.restaurant_membership_audit_events
      DISABLE TRIGGER restaurant_membership_audit_events_immutable
    `);

    const disabledTriggerResult = await client.query(`
      SELECT tgenabled
      FROM pg_catalog.pg_trigger
      WHERE tgrelid = pg_catalog.to_regclass(
        'public.restaurant_membership_audit_events'
      )
        AND tgname = 'restaurant_membership_audit_events_immutable'
        AND NOT tgisinternal
    `);

    if (disabledTriggerResult.rows[0]?.tgenabled !== 'D') {
      throw new Error(
        'Audit immutability trigger could not be verified as disabled for cleanup.',
      );
    }

    // Remove referencing audit records before deleting membership and user rows.
    const auditEvents = await client.query(
      'DELETE FROM public.restaurant_membership_audit_events',
    );

    const remainingAudit = await client.query(`
      SELECT COUNT(*)::integer AS count
      FROM public.restaurant_membership_audit_events
    `);

    if (remainingAudit.rows[0].count !== 0) {
      throw new Error('Backend test cleanup left audit events behind.');
    }

    // Re-enable the trigger before any later cleanup work or transaction commit.
    await client.query(`
      ALTER TABLE public.restaurant_membership_audit_events
      ENABLE TRIGGER restaurant_membership_audit_events_immutable
    `);

    const enabledTriggerResult = await client.query(`
      SELECT tgenabled
      FROM pg_catalog.pg_trigger
      WHERE tgrelid = pg_catalog.to_regclass(
        'public.restaurant_membership_audit_events'
      )
        AND tgname = 'restaurant_membership_audit_events_immutable'
        AND NOT tgisinternal
    `);

    if (enabledTriggerResult.rows[0]?.tgenabled !== 'O') {
      throw new Error(
        'Audit immutability trigger was not restored before cleanup could commit.',
      );
    }

    // All test-owned domain data and rate-limit state are reset by the
    // dedicated migrator in this same transaction.
    const rateLimits = await client.query(
      'DELETE FROM public.auth_rate_limits',
    );

    const memberships = await client.query(
      'DELETE FROM public.restaurant_memberships',
    );

    const restaurants = await client.query(
      'DELETE FROM public.restaurants',
    );

    const sessions = await client.query(
      'DELETE FROM public.user_sessions',
    );

    const users = await client.query(
      'DELETE FROM public.users',
    );

    const remainingResult = await client.query(`
      SELECT
        (
          SELECT COUNT(*)::integer
          FROM public.auth_rate_limits
        ) AS rate_limits,

        (
          SELECT COUNT(*)::integer
          FROM public.restaurant_membership_audit_events
        ) AS audit_events,

        (
          SELECT COUNT(*)::integer
          FROM public.restaurant_memberships
        ) AS memberships,

        (
          SELECT COUNT(*)::integer
          FROM public.restaurants
        ) AS restaurants,

        (
          SELECT COUNT(*)::integer
          FROM public.user_sessions
        ) AS sessions,

        (
          SELECT COUNT(*)::integer
          FROM public.users
        ) AS users
    `);

    const remaining = remainingResult.rows[0];

    for (const [table, count] of Object.entries(remaining)) {
      if (count !== 0) {
        throw new Error(
          `Backend test cleanup left ${count} records in ${table}.`,
        );
      }
    }

    await client.query('COMMIT');
    transactionStarted = false;

    return {
      rateLimits: rateLimits.rowCount,
      auditEvents: auditEvents.rowCount,
      memberships: memberships.rowCount,
      restaurants: restaurants.rowCount,
      sessions: sessions.rowCount,
      users: users.rowCount,
    };
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the original cleanup error.
      }
    }

    throw error;
  } finally {
    client.release();
  }
}
