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
    };
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  for (const id of ids) {
    if (typeof id !== 'string' || !uuidPattern.test(id)) {
      throw new TypeError('E2E cleanup received an invalid user identifier.');
    }
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    // Verify the actual connection immediately before destructive cleanup.
    await assertE2EDatabaseIdentity(client);

    await client.query('BEGIN');
    transactionStarted = true;

    const sessions = await client.query(
      `
        DELETE FROM public.user_sessions
        WHERE sess ->> 'userId' = ANY($1::text[])
      `,
      [ids],
    );

    // Remove memberships belonging to test users, created by them,
    // or attached to restaurants owned by them.
    await client.query(
      `
        DELETE FROM public.restaurant_memberships
        WHERE user_id = ANY($1::uuid[])
           OR created_by_user_id = ANY($1::uuid[])
           OR restaurant_id IN (
             SELECT id
             FROM public.restaurants
             WHERE created_by_user_id = ANY($1::uuid[])
           )
      `,
      [ids],
    );

    const restaurants = await client.query(
      `
        DELETE FROM public.restaurants
        WHERE created_by_user_id = ANY($1::uuid[])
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

    await client.query('COMMIT');
    transactionStarted = false;

    return {
      sessions: sessions.rowCount,
      memberships: 'removed',
      restaurants: restaurants.rowCount,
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