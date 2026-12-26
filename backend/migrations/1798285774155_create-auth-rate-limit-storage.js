/**
 * Create shared PostgreSQL storage for authentication rate limits.
 *
 * Column order and types must remain compatible with RateLimiterPostgres:
 * key VARCHAR(255), points INTEGER, expire BIGINT.
 *
 * The table is created by migrations, not by the application process.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.auth_rate_limits (
      key VARCHAR(255) PRIMARY KEY,
      points INTEGER NOT NULL DEFAULT 0,
      expire BIGINT
    );

    CREATE INDEX auth_rate_limits_expire_idx
      ON public.auth_rate_limits (expire);
  `);
};

/**
 * Remove shared authentication rate-limit storage.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.auth_rate_limits;
  `);
};