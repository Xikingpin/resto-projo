
/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Create the initial Resto Pro users table.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT users_name_nonempty
        CHECK (name = BTRIM(name) AND name <> ''),

      CONSTRAINT users_email_normalized
        CHECK (
          email = LOWER(BTRIM(email))
          AND email <> ''
        ),

      CONSTRAINT users_email_unique
        UNIQUE (email),

      CONSTRAINT users_password_hash_argon2id
        CHECK (password_hash LIKE '$argon2id$%')
    );

    CREATE OR REPLACE FUNCTION public.set_users_updated_at()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = pg_catalog
    AS $function$
    BEGIN
      NEW.updated_at = CURRENT_TIMESTAMP;
      RETURN NEW;
    END;
    $function$;

    CREATE TRIGGER users_set_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.set_users_updated_at();
  `);
};

/**
 * Reverse the users table migration.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.users;
    DROP FUNCTION public.set_users_updated_at();
  `);
};
