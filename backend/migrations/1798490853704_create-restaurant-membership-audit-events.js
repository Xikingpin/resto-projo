/**
 * Create an append-only audit trail for restaurant membership changes.
 *
 * The audit record references the membership and actor without duplicating
 * restaurant identity or storing user profile information.
 *
 * Application roles receive SELECT and INSERT only. Database-level triggers
 * reject UPDATE, DELETE and TRUNCATE operations.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.restaurant_membership_audit_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      membership_id UUID NOT NULL,
      actor_user_id UUID NOT NULL,

      actor_role TEXT NOT NULL,
      event_type TEXT NOT NULL,

      before_role TEXT,
      after_role TEXT NOT NULL,

      before_status TEXT,
      after_status TEXT NOT NULL,

      request_id UUID NOT NULL,
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT restaurant_membership_audit_membership_fkey
        FOREIGN KEY (membership_id)
        REFERENCES public.restaurant_memberships(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

      CONSTRAINT restaurant_membership_audit_actor_fkey
        FOREIGN KEY (actor_user_id)
        REFERENCES public.users(id)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

      CONSTRAINT restaurant_membership_audit_actor_role_valid
        CHECK (actor_role IN ('owner', 'administrator')),

      CONSTRAINT restaurant_membership_audit_administrator_target_staff
        CHECK (
          actor_role <> 'administrator'
          OR (
            after_role = 'staff'
            AND (before_role IS NULL OR before_role = 'staff')
          )
        ),

      CONSTRAINT restaurant_membership_audit_event_type_valid
        CHECK (
          event_type IN (
            'membership.added',
            'membership.role_changed',
            'membership.suspended',
            'membership.reactivated',
            'membership.revoked'
          )
        ),

      CONSTRAINT restaurant_membership_audit_before_role_valid
        CHECK (
          before_role IS NULL
          OR before_role IN ('owner', 'administrator', 'staff')
        ),

      CONSTRAINT restaurant_membership_audit_after_role_valid
        CHECK (after_role IN ('owner', 'administrator', 'staff')),

      CONSTRAINT restaurant_membership_audit_target_not_owner
        CHECK (
          before_role IS DISTINCT FROM 'owner'
          AND after_role <> 'owner'
        ),

      CONSTRAINT restaurant_membership_audit_before_status_valid
        CHECK (
          before_status IS NULL
          OR before_status IN ('pending', 'active', 'suspended', 'revoked')
        ),

      CONSTRAINT restaurant_membership_audit_after_status_valid
        CHECK (
          after_status IN ('pending', 'active', 'suspended', 'revoked')
        ),

      CONSTRAINT restaurant_membership_audit_before_state_complete
        CHECK (
          (before_role IS NULL) = (before_status IS NULL)
        ),

      CONSTRAINT restaurant_membership_audit_event_before_state_valid
        CHECK (
          (
            event_type = 'membership.added'
            AND before_role IS NULL
            AND before_status IS NULL
          )
          OR
          (
            event_type <> 'membership.added'
            AND before_role IS NOT NULL
            AND before_status IS NOT NULL
          )
        ),

      CONSTRAINT restaurant_membership_audit_added_state_active
        CHECK (
          event_type <> 'membership.added'
          OR after_status = 'active'
        ),

      CONSTRAINT restaurant_membership_audit_role_changed_transition
        CHECK (
          event_type <> 'membership.role_changed'
          OR (
            actor_role = 'owner'
            AND before_role <> after_role
            AND before_status = 'active'
            AND after_status = 'active'
          )
        ),

      CONSTRAINT restaurant_membership_audit_suspended_transition
        CHECK (
          event_type <> 'membership.suspended'
          OR (
            before_status = 'active'
            AND after_status = 'suspended'
            AND before_role = after_role
          )
        ),

      CONSTRAINT restaurant_membership_audit_reactivated_transition
        CHECK (
          event_type <> 'membership.reactivated'
          OR (
            before_status IN ('suspended', 'revoked')
            AND after_status = 'active'
            AND (
              before_status <> 'suspended'
              OR before_role = after_role
            )
          )
        ),

      CONSTRAINT restaurant_membership_audit_revoked_transition
        CHECK (
          event_type <> 'membership.revoked'
          OR (
            before_status IN ('active', 'suspended')
            AND after_status = 'revoked'
            AND before_role = after_role
          )
        )
    );

    CREATE INDEX restaurant_membership_audit_membership_time_idx
      ON public.restaurant_membership_audit_events
        (membership_id, occurred_at DESC, id DESC);

    CREATE INDEX restaurant_membership_audit_actor_time_idx
      ON public.restaurant_membership_audit_events
        (actor_user_id, occurred_at DESC, id DESC);

    CREATE INDEX restaurant_membership_audit_request_id_idx
      ON public.restaurant_membership_audit_events (request_id);

    CREATE FUNCTION public.reject_restaurant_membership_audit_mutation()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = pg_catalog
    AS $function$
    BEGIN
      RAISE EXCEPTION 'restaurant membership audit events are append-only'
        USING ERRCODE = '55000';

      RETURN NULL;
    END;
    $function$;

    CREATE TRIGGER restaurant_membership_audit_events_immutable
      BEFORE UPDATE OR DELETE OR TRUNCATE
      ON public.restaurant_membership_audit_events
      FOR EACH STATEMENT
      EXECUTE FUNCTION public.reject_restaurant_membership_audit_mutation();

    -- Remove the default PUBLIC grant and any migration-role default DML
    -- grants inherited when this table was created.
    REVOKE ALL PRIVILEGES
      ON TABLE public.restaurant_membership_audit_events
      FROM PUBLIC;

    REVOKE ALL PRIVILEGES
      ON FUNCTION public.reject_restaurant_membership_audit_mutation()
      FROM PUBLIC;

    -- Backend and E2E databases intentionally use different application
    -- roles. Grant only the privileges required by the application.
    DO $privileges$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'resto_projo_app'
      ) THEN
        EXECUTE '
          REVOKE ALL PRIVILEGES
          ON TABLE public.restaurant_membership_audit_events
          FROM resto_projo_app
        ';

        EXECUTE '
          GRANT SELECT, INSERT
          ON TABLE public.restaurant_membership_audit_events
          TO resto_projo_app
        ';

        EXECUTE '
          REVOKE ALL PRIVILEGES
          ON FUNCTION public.reject_restaurant_membership_audit_mutation()
          FROM resto_projo_app
        ';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'resto_projo_e2e_app'
      ) THEN
        EXECUTE '
          REVOKE ALL PRIVILEGES
          ON TABLE public.restaurant_membership_audit_events
          FROM resto_projo_e2e_app
        ';

        EXECUTE '
          GRANT SELECT, INSERT
          ON TABLE public.restaurant_membership_audit_events
          TO resto_projo_e2e_app
        ';

        EXECUTE '
          REVOKE ALL PRIVILEGES
          ON FUNCTION public.reject_restaurant_membership_audit_mutation()
          FROM resto_projo_e2e_app
        ';
      END IF;
    END;
    $privileges$;
  `);
};

/**
 * Remove membership audit storage and its immutability trigger.
 *
 * This migration does not delete memberships, users or restaurants.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.restaurant_membership_audit_events;

    DROP FUNCTION public.reject_restaurant_membership_audit_mutation();
  `);
};
