/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Create restaurants and restaurant membership tables.
 *
 * User identity remains in the existing users table.
 * Restaurant-specific roles belong to memberships.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.restaurants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      name TEXT NOT NULL,
      status TEXT NOT NULL,
      created_by_user_id UUID NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT restaurants_name_nonempty
        CHECK (name = BTRIM(name) AND name <> ''),

      CONSTRAINT restaurants_status_valid
        CHECK (status IN ('active', 'suspended', 'archived')),

      CONSTRAINT restaurants_created_by_user_id_fkey
        FOREIGN KEY (created_by_user_id)
        REFERENCES public.users(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT
    );

    CREATE TABLE public.restaurant_memberships (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      restaurant_id UUID NOT NULL,
      user_id UUID NOT NULL,

      role TEXT NOT NULL,
      status TEXT NOT NULL,

      created_by_user_id UUID NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

      activated_at TIMESTAMPTZ,
      suspended_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,

      CONSTRAINT restaurant_memberships_role_valid
        CHECK (role IN ('owner', 'administrator', 'staff')),

      CONSTRAINT restaurant_memberships_status_valid
        CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),

      CONSTRAINT restaurant_memberships_owner_must_be_active
        CHECK (role <> 'owner' OR status = 'active'),

      CONSTRAINT restaurant_memberships_restaurant_user_unique
        UNIQUE (restaurant_id, user_id),

      CONSTRAINT restaurant_memberships_restaurant_id_fkey
        FOREIGN KEY (restaurant_id)
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

      CONSTRAINT restaurant_memberships_user_id_fkey
        FOREIGN KEY (user_id)
        REFERENCES public.users(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

      CONSTRAINT restaurant_memberships_created_by_user_id_fkey
        FOREIGN KEY (created_by_user_id)
        REFERENCES public.users(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT
    );

    CREATE UNIQUE INDEX restaurant_memberships_active_owner_per_restaurant_uidx
      ON public.restaurant_memberships (restaurant_id)
      WHERE role = 'owner' AND status = 'active';

    CREATE INDEX restaurant_memberships_user_status_idx
      ON public.restaurant_memberships (user_id, status);

    CREATE INDEX restaurant_memberships_restaurant_status_role_idx
      ON public.restaurant_memberships (restaurant_id, status, role);

    CREATE FUNCTION public.set_restaurant_domain_updated_at()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = pg_catalog
    AS $function$
    BEGIN
      IF NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id THEN
        RAISE EXCEPTION 'created_by_user_id is immutable'
          USING ERRCODE = '23514';
      END IF;

      NEW.updated_at = CURRENT_TIMESTAMP;
      RETURN NEW;
    END;
    $function$;

    CREATE TRIGGER restaurants_set_updated_at
      BEFORE UPDATE ON public.restaurants
      FOR EACH ROW
      EXECUTE FUNCTION public.set_restaurant_domain_updated_at();

    CREATE TRIGGER restaurant_memberships_set_updated_at
      BEFORE UPDATE ON public.restaurant_memberships
      FOR EACH ROW
      EXECUTE FUNCTION public.set_restaurant_domain_updated_at();
  `);
};

/**
 * Remove restaurant memberships and restaurants.
 *
 * Existing users, sessions, and their migration history are untouched.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.restaurant_memberships;
    DROP TABLE public.restaurants;

    DROP FUNCTION public.set_restaurant_domain_updated_at();
  `);
};