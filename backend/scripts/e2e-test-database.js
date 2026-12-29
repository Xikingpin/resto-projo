import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const environmentPath = fileURLToPath(
  new URL('../.env.e2e', import.meta.url),
);

const EXPECTED_DATABASE = 'resto_projo_e2e';
const EXPECTED_USER = 'resto_projo_e2e_app';
const EXPECTED_HOST = '127.0.0.1';
const EXPECTED_PORT = 5433;

function readEnvironment() {
  if (!fs.existsSync(environmentPath)) {
    throw new Error('E2E database environment file is missing.');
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
      throw new Error('E2E database environment contains an invalid entry.');
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) {
      throw new Error('E2E database environment contains an invalid key.');
    }

    if (Object.hasOwn(environment, key)) {
      throw new Error(`Duplicate E2E database environment key: ${key}`);
    }

    environment[key] = value;
  }

  const required = [
    'DB_HOST',
    'DB_PORT',
    'DB_NAME',
    'DB_APP_USER',
    'DB_APP_PASSWORD',
  ];

  for (const name of required) {
    if (!environment[name]) {
      throw new Error(`Missing E2E database environment variable: ${name}`);
    }
  }

  const expected = {
    DB_HOST: EXPECTED_HOST,
    DB_PORT: String(EXPECTED_PORT),
    DB_NAME: EXPECTED_DATABASE,
    DB_APP_USER: EXPECTED_USER,
  };

  for (const [name, value] of Object.entries(expected)) {
    if (environment[name] !== value) {
      throw new Error(`Unexpected E2E database setting: ${name}`);
    }
  }

  return environment;
}

export function createE2EDatabasePool() {
  const environment = readEnvironment();

  return new Pool({
    host: environment.DB_HOST,
    port: Number(environment.DB_PORT),
    database: environment.DB_NAME,
    user: environment.DB_APP_USER,
    password: environment.DB_APP_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
  });
}

export async function assertE2EDatabaseIdentity(queryable) {
  const result = await queryable.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      inet_server_port() AS server_port,
      role.rolsuper AS is_superuser,
      role.rolcreatedb AS can_create_database,
      role.rolcreaterole AS can_create_roles
    FROM pg_roles AS role
    WHERE role.rolname = current_user
  `);

  const state = result.rows[0];

  if (!state) {
    throw new Error('E2E database connection identity could not be verified.');
  }

  if (state.database_name !== EXPECTED_DATABASE) {
    throw new Error('Database identity mismatch. Refusing E2E database operation.');
  }

  if (state.database_user !== EXPECTED_USER) {
    throw new Error('Database role mismatch. Refusing E2E database operation.');
  }

  if (Number(state.server_port) !== EXPECTED_PORT) {
    throw new Error('PostgreSQL port mismatch. Refusing E2E database operation.');
  }

  if (
    state.is_superuser ||
    state.can_create_database ||
    state.can_create_roles
  ) {
    throw new Error('E2E application role has unexpected elevated privileges.');
  }

  return Object.freeze({
    database: state.database_name,
    user: state.database_user,
    port: Number(state.server_port),
  });
}

export async function resetE2EAuthRateLimits(pool) {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    // Verify the exact E2E database and least-privilege role
    // on the same connection used for the destructive operation.
    await assertE2EDatabaseIdentity(client);

    await client.query('BEGIN');
    transactionStarted = true;

    const deleted = await client.query(
      'DELETE FROM public.auth_rate_limits',
    );

    const remaining = await client.query(
      'SELECT COUNT(*)::integer AS count FROM public.auth_rate_limits',
    );

    if (remaining.rows[0].count !== 0) {
      throw new Error('E2E authentication rate-limit reset was incomplete.');
    }

    await client.query('COMMIT');
    transactionStarted = false;

    return deleted.rowCount;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the original reset error.
      }
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function cleanupE2ECreatedUsers(pool, userIds) {
  if (!Array.isArray(userIds)) {
    throw new TypeError('E2E cleanup requires an array of created user IDs.');
  }

  const ids = [...new Set(userIds)];

  if (ids.length === 0) {
    return {
      sessions: 0,
      memberships: 0,
      restaurants: 0,
      users: 0,
      auditEvents: 0,
    };
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  for (const id of ids) {
    if (typeof id !== 'string' || !uuidPattern.test(id)) {
      throw new TypeError('E2E cleanup received an invalid user identifier.');
    }
  }

  // Verify the regular E2E application connection independently.
  await assertE2EDatabaseIdentity(pool);

  // All destructive operations run through the dedicated migrator role.
  const migrationPool = createE2EMigrationDatabasePool();

  try {
    return await cleanupE2ECreatedUsersUsingMigrator(
      migrationPool,
      ids,
    );
  } finally {
    await migrationPool.end();
  }
}
const migrationEnvironmentPath = fileURLToPath(
  new URL('../.env.e2e.migrate', import.meta.url),
);

const EXPECTED_MIGRATION_DATABASE = 'resto_projo_e2e';
const EXPECTED_MIGRATION_HOST = '127.0.0.1';
const EXPECTED_MIGRATION_PORT = 5433;
const EXPECTED_MIGRATOR_USER = 'resto_projo_e2e_migrator';
const EXPECTED_E2E_APPLICATION_USER = 'resto_projo_e2e_app';

function readE2EMigrationEnvironment() {
  if (!fs.existsSync(migrationEnvironmentPath)) {
    throw new Error('E2E migration environment file is missing.');
  }

  const source = fs.readFileSync(migrationEnvironmentPath, 'utf8');
  const environment = {};

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');

    if (separator < 1) {
      throw new Error('E2E migration environment contains an invalid entry.');
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) {
      throw new Error('E2E migration environment contains an invalid key.');
    }

    if (Object.hasOwn(environment, key)) {
      throw new Error(`Duplicate E2E migration environment key: ${key}`);
    }

    environment[key] = value;
  }

  const required = [
    'DB_HOST',
    'DB_PORT',
    'DB_NAME',
    'DB_MIGRATOR_USER',
    'DB_MIGRATOR_PASSWORD',
  ];

  for (const name of required) {
    if (!environment[name]) {
      throw new Error(`Missing E2E migration environment variable: ${name}`);
    }
  }

  const expected = {
    DB_HOST: EXPECTED_MIGRATION_HOST,
    DB_PORT: String(EXPECTED_MIGRATION_PORT),
    DB_NAME: EXPECTED_MIGRATION_DATABASE,
    DB_MIGRATOR_USER: EXPECTED_MIGRATOR_USER,
  };

  for (const [name, value] of Object.entries(expected)) {
    if (environment[name] !== value) {
      throw new Error(`Unexpected E2E migration setting: ${name}`);
    }
  }

  return environment;
}

/**
 * Create a dedicated connection pool for E2E database migrations and cleanup.
 *
 * Migration credentials remain local to this parser and are not copied
 * into process.env or the E2E application connection.
 */
export function createE2EMigrationDatabasePool() {
  const environment = readE2EMigrationEnvironment();

  return new Pool({
    host: EXPECTED_MIGRATION_HOST,
    port: EXPECTED_MIGRATION_PORT,
    database: EXPECTED_MIGRATION_DATABASE,
    user: EXPECTED_MIGRATOR_USER,
    password: environment.DB_MIGRATOR_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
  });
}

/**
 * Verify the dedicated E2E migration connection and least-privilege roles.
 *
 * @param {import('pg').Pool | import('pg').PoolClient} queryable
 */
export async function assertE2EMigrationDatabaseIdentity(queryable) {
  if (!queryable || typeof queryable.query !== 'function') {
    throw new TypeError(
      'A PostgreSQL queryable is required for E2E migration identity verification.',
    );
  }

  const result = await queryable.query(
    `
      SELECT
        current_database() AS database_name,
        current_user AS database_user,
        inet_server_port() AS server_port,

        migration_role.rolsuper AS migrator_is_superuser,
        migration_role.rolcreatedb AS migrator_can_create_database,
        migration_role.rolcreaterole AS migrator_can_create_roles,

        (
          SELECT pg_catalog.pg_get_userbyid(relation.relowner)
          FROM pg_catalog.pg_class AS relation
          WHERE relation.oid = pg_catalog.to_regclass(
            'public.restaurant_memberships'
          )
        ) AS memberships_owner,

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
          'USAGE'
        ) AS application_has_public_usage,

        pg_catalog.has_schema_privilege(
          application_role.oid,
          'public',
          'CREATE'
        ) AS application_has_public_create

      FROM pg_catalog.pg_roles AS migration_role
      JOIN pg_catalog.pg_roles AS application_role
        ON application_role.rolname = $1

      WHERE migration_role.rolname = current_user
    `,
    [EXPECTED_E2E_APPLICATION_USER],
  );

  const state = result.rows[0];

  if (!state) {
    throw new Error('E2E migration database identity could not be verified.');
  }

  if (state.database_name !== EXPECTED_MIGRATION_DATABASE) {
    throw new Error(
      'Database identity mismatch. Refusing E2E migration operation.',
    );
  }

  if (state.database_user !== EXPECTED_MIGRATOR_USER) {
    throw new Error(
      'Database role mismatch. Refusing E2E migration operation.',
    );
  }

  if (Number(state.server_port) !== EXPECTED_MIGRATION_PORT) {
    throw new Error(
      'PostgreSQL port mismatch. Refusing E2E migration operation.',
    );
  }

  if (
    state.migrator_is_superuser ||
    state.migrator_can_create_database ||
    state.migrator_can_create_roles
  ) {
    throw new Error(
      'E2E migration role has unexpected elevated privileges.',
    );
  }

  if (state.memberships_owner !== EXPECTED_MIGRATOR_USER) {
    throw new Error(
      'E2E migrator does not own the restaurant membership table.',
    );
  }

  if (
    state.application_is_superuser ||
    state.application_can_create_database ||
    state.application_can_create_roles ||
    state.application_is_migrator_member
  ) {
    throw new Error(
      'E2E application role has unexpected elevated privileges.',
    );
  }

  if (
    !state.application_has_public_usage ||
    state.application_has_public_create
  ) {
    throw new Error(
      'E2E application schema privileges do not match the least-privilege policy.',
    );
  }

  return Object.freeze({
    database: state.database_name,
    user: state.database_user,
    port: Number(state.server_port),
  });
}

/**
 * Delete E2E-owned records and their audit events using the dedicated
 * migrator role. This function is called only by cleanupE2ECreatedUsers.
 *
 * The immutability trigger is disabled only within this transaction.
 * It is re-enabled and verified before commit. A failed cleanup rolls back
 * the trigger change and every deletion.
 *
 * @param {import('pg').Pool} migrationPool
 * @param {string[]} ids
 */
async function cleanupE2ECreatedUsersUsingMigrator(migrationPool, ids) {
  const client = await migrationPool.connect();
  let transactionStarted = false;

  try {
    await assertE2EMigrationDatabaseIdentity(client);

    await client.query('BEGIN');
    transactionStarted = true;

    const auditStateResult = await client.query(
      `
        SELECT
          pg_catalog.pg_get_userbyid(relation.relowner) AS table_owner,

          audit_trigger.tgname AS trigger_name,
          audit_trigger.tgenabled AS trigger_state,

          pg_catalog.pg_get_userbyid(
            trigger_function.proowner
          ) AS trigger_function_owner,

          has_table_privilege(
            current_user,
            relation.oid,
            'DELETE'
          ) AS migrator_can_delete,

          has_table_privilege(
            'resto_projo_e2e_app',
            relation.oid,
            'SELECT'
          ) AS app_can_select,

          has_table_privilege(
            'resto_projo_e2e_app',
            relation.oid,
            'INSERT'
          ) AS app_can_insert,

          has_table_privilege(
            'resto_projo_e2e_app',
            relation.oid,
            'UPDATE'
          ) AS app_can_update,

          has_table_privilege(
            'resto_projo_e2e_app',
            relation.oid,
            'DELETE'
          ) AS app_can_delete,

          has_table_privilege(
            'resto_projo_e2e_app',
            relation.oid,
            'TRUNCATE'
          ) AS app_can_truncate,

          has_table_privilege(
  'resto_projo_e2e_app',
            relation.oid,
  'REFERENCES'
          ) AS app_can_reference,

          has_table_privilege(
  'resto_projo_e2e_app',
            relation.oid,
  'TRIGGER'
          ) AS app_can_create_trigger,

          has_function_privilege(
  'resto_projo_e2e_app',
            trigger_function.oid,
  'EXECUTE'
          ) AS app_can_execute_trigger_function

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
      `,
    );

    const auditState = auditStateResult.rows[0];

    if (!auditState) {
      throw new Error(
        'E2E membership audit table is missing. Refusing cleanup.',
      );
    }

    if (auditState.table_owner !== EXPECTED_MIGRATOR_USER) {
      throw new Error(
        'E2E migrator does not own the membership audit table.',
      );
    }

    if (auditState.trigger_name !== 'restaurant_membership_audit_events_immutable') {
      throw new Error(
        'E2E membership audit immutability trigger is missing.',
      );
    }

    if (auditState.trigger_function_owner !== EXPECTED_MIGRATOR_USER) {
      throw new Error(
        'E2E migrator does not own the audit immutability trigger function.',
      );
    }

    if (auditState.trigger_state !== 'O') {
      throw new Error(
        'E2E audit immutability trigger is not enabled normally.',
      );
    }

    if (!auditState.migrator_can_delete) {
      throw new Error(
        'E2E migrator cannot perform audit cleanup.',
      );
    }

    if (
      !auditState.app_can_select ||
      !auditState.app_can_insert ||
      auditState.app_can_update ||
      auditState.app_can_delete ||
      auditState.app_can_truncate ||
      auditState.app_can_reference ||
      auditState.app_can_create_trigger ||
      auditState.app_can_execute_trigger_function
    ) {
      throw new Error(
        'E2E application-role audit permissions violate the SELECT/INSERT-only policy.',
      );
    }

    // Identify every membership that will be removed before deleting audit rows.
    // This includes memberships owned by test users, created by them, or
    // attached to restaurants created by them.
    const membershipIdsResult = await client.query(
      `
        SELECT COALESCE(
          array_agg(membership.id),
          ARRAY[]::uuid[]
        ) AS membership_ids

        FROM public.restaurant_memberships AS membership

        WHERE membership.user_id = ANY($1::uuid[])
           OR membership.created_by_user_id = ANY($1::uuid[])
           OR membership.restaurant_id IN (
             SELECT restaurant.id
             FROM public.restaurants AS restaurant
             WHERE restaurant.created_by_user_id = ANY($1::uuid[])
           )
      `,
      [ids],
    );

    const membershipIds = membershipIdsResult.rows[0].membership_ids;

    // The table owner temporarily disables only this specific trigger.
    // The operation is inside the same transaction as all following deletes.
    await client.query(`
      ALTER TABLE public.restaurant_membership_audit_events
      DISABLE TRIGGER restaurant_membership_audit_events_immutable
    `);

    const disabledTriggerResult = await client.query(
      `
        SELECT tgenabled
        FROM pg_catalog.pg_trigger
        WHERE tgrelid = pg_catalog.to_regclass(
          'public.restaurant_membership_audit_events'
        )
          AND tgname = 'restaurant_membership_audit_events_immutable'
          AND NOT tgisinternal
      `,
    );

    if (disabledTriggerResult.rows[0]?.tgenabled !== 'D') {
      throw new Error(
        'E2E audit immutability trigger could not be verified as disabled.',
      );
    }

    // Remove audit records where a test account acted or where the referenced
    // membership is about to be removed. Both foreign-key paths are covered.
    const auditEvents = await client.query(
      `
        DELETE FROM public.restaurant_membership_audit_events
        WHERE actor_user_id = ANY($1::uuid[])
           OR membership_id = ANY($2::uuid[])
      `,
      [ids, membershipIds],
    );

    const remainingAudit = await client.query(
      `
        SELECT COUNT(*)::integer AS count
        FROM public.restaurant_membership_audit_events
        WHERE actor_user_id = ANY($1::uuid[])
           OR membership_id = ANY($2::uuid[])
      `,
      [ids, membershipIds],
    );

    if (remainingAudit.rows[0].count !== 0) {
      throw new Error(
        'E2E cleanup left audit events referencing test data.',
      );
    }

    // Restore normal immutability before deleting domain records or committing.
    await client.query(`
      ALTER TABLE public.restaurant_membership_audit_events
      ENABLE TRIGGER restaurant_membership_audit_events_immutable
    `);

    const enabledTriggerResult = await client.query(
      `
        SELECT tgenabled
        FROM pg_catalog.pg_trigger
        WHERE tgrelid = pg_catalog.to_regclass(
          'public.restaurant_membership_audit_events'
        )
          AND tgname = 'restaurant_membership_audit_events_immutable'
          AND NOT tgisinternal
      `,
    );

    if (enabledTriggerResult.rows[0]?.tgenabled !== 'O') {
      throw new Error(
        'E2E audit immutability trigger was not restored before commit.',
      );
    }

    const memberships = await client.query(
      `
        DELETE FROM public.restaurant_memberships
        WHERE user_id = ANY($1::uuid[])
           OR created_by_user_id = ANY($1::uuid[])
           OR id = ANY($2::uuid[])
      `,
      [ids, membershipIds],
    );

    const restaurants = await client.query(
      `
        DELETE FROM public.restaurants
        WHERE created_by_user_id = ANY($1::uuid[])
      `,
      [ids],
    );

    const sessions = await client.query(
      `
        DELETE FROM public.user_sessions
        WHERE sess ->> 'userId' = ANY($1::text[])
      `,
      [ids],
    );

    const users = await client.query(
      `
        DELETE FROM public.users
        WHERE id = ANY($1::uuid[])
      `,
      [ids],
    );

    const remainingResult = await client.query(
      `
        SELECT
          (
            SELECT COUNT(*)::integer
            FROM public.users
            WHERE id = ANY($1::uuid[])
          ) AS users,

          (
            SELECT COUNT(*)::integer
            FROM public.user_sessions
            WHERE sess ->> 'userId' = ANY($2::text[])
          ) AS sessions,

          (
            SELECT COUNT(*)::integer
            FROM public.restaurant_memberships
            WHERE user_id = ANY($1::uuid[])
               OR created_by_user_id = ANY($1::uuid[])
               OR id = ANY($3::uuid[])
          ) AS memberships,

          (
            SELECT COUNT(*)::integer
            FROM public.restaurants
            WHERE created_by_user_id = ANY($1::uuid[])
          ) AS restaurants,

          (
            SELECT COUNT(*)::integer
            FROM public.restaurant_membership_audit_events
            WHERE actor_user_id = ANY($1::uuid[])
               OR membership_id = ANY($3::uuid[])
          ) AS audit_events
      `,
      [ids, ids, membershipIds],
    );

    const remaining = remainingResult.rows[0];

    for (const [table, count] of Object.entries(remaining)) {
      if (count !== 0) {
        throw new Error(
          `E2E cleanup left ${count} records in ${table}.`,
        );
      }
    }

    await client.query('COMMIT');
    transactionStarted = false;

    return {
      sessions: sessions.rowCount,
      memberships: memberships.rowCount,
      restaurants: restaurants.rowCount,
      users: users.rowCount,
      auditEvents: auditEvents.rowCount,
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
