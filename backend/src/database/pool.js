import { Pool } from 'pg';
import { env } from '../config/env.js';
import { logger } from '../logging/logger.js';

const pool = new Pool({
  host: env.database.host,
  port: env.database.port,
  database: env.database.name,

  // Express uses the restricted application account.
  user: env.database.app.user,
  password: env.database.app.password,

  // Connection pool configuration.
  max: env.database.pool.max,
  idleTimeoutMillis: env.database.pool.idleTimeoutMillis,
  connectionTimeoutMillis: env.database.pool.connectionTimeoutMillis,
});

// Handle errors from clients that are idle in the pool.
// Do not expose database credentials or connection details in logs.
pool.on('error', () => {
  logger.error(
    { event: 'database.pool.idle_client_error' },
    'Unexpected error on an idle PostgreSQL connection.',
  );
});

export default pool;
