/**
 * Require membership reactivation audit events to preserve the member role.
 *
 * Reactivation changes membership status only. Role changes are a separate
 * Owner-only operation and must have their own audit event.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE public.restaurant_membership_audit_events
      DROP CONSTRAINT restaurant_membership_audit_reactivated_transition,

      ADD CONSTRAINT restaurant_membership_audit_reactivated_transition
        CHECK (
          event_type <> 'membership.reactivated'
          OR (
            before_status IN ('suspended', 'revoked')
            AND after_status = 'active'
            AND before_role = after_role
          )
        );
  `);
};

/**
 * Restore the previous reactivation constraint.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.sql(`
    ALTER TABLE public.restaurant_membership_audit_events
      DROP CONSTRAINT restaurant_membership_audit_reactivated_transition,

      ADD CONSTRAINT restaurant_membership_audit_reactivated_transition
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
        );
  `);
};
