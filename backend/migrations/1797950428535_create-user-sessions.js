/**
 * Create persistent PostgreSQL storage for Express sessions.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.user_sessions (
      sid VARCHAR NOT NULL,
      sess JSON NOT NULL,
      expire TIMESTAMPTZ(6) NOT NULL,

      CONSTRAINT user_sessions_pkey
        PRIMARY KEY (sid)
    );

    CREATE INDEX user_sessions_expire_idx
      ON public.user_sessions (expire);
  `);
};

/**
 * Remove persistent Express session storage.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.user_sessions;
  `);
};
