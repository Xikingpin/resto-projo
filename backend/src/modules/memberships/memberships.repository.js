import pool from '../../database/pool.js';

const MEMBERSHIP_SELECT = `
  membership.id AS membership_id,
  membership.restaurant_id,
  membership.role,
  membership.status,
  membership.created_at,
  membership.updated_at,
  membership.activated_at,
  membership.suspended_at,
  membership.revoked_at,
  member_user.id AS user_id,
  member_user.name AS user_name,
  member_user.email AS user_email
`;

function toMembership(row) {
  return {
    id: row.membership_id,
    restaurant_id: row.restaurant_id,
    role: row.role,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    activated_at: row.activated_at,
    suspended_at: row.suspended_at,
    revoked_at: row.revoked_at,
    user: {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email,
    },
  };
}

// A missing result means that the restaurant is inaccessible to the
// authenticated user. An empty array means that the user is authorized
// to read the roster, but no memberships are visible under their role.
//
// Approved membership-management read boundary:
// - Owner: all memberships, including the Owner membership.
// - Administrator: Staff memberships only.
// - Staff: no roster access.
export async function listAccessibleMemberships(
  restaurantId,
  userId,
) {
  const query = `
    SELECT
      ${MEMBERSHIP_SELECT}
    FROM public.restaurants AS restaurant
    INNER JOIN public.restaurant_memberships AS actor
      ON actor.restaurant_id = restaurant.id
      AND actor.user_id = $2
      AND actor.status = 'active'
      AND actor.role IN ('owner', 'administrator')
    LEFT JOIN public.restaurant_memberships AS membership
      ON membership.restaurant_id = restaurant.id
      AND (
        actor.role = 'owner'
        OR (
          actor.role = 'administrator'
          AND membership.role = 'staff'
        )
      )
    LEFT JOIN public.users AS member_user
      ON member_user.id = membership.user_id
    WHERE restaurant.id = $1
      AND restaurant.status = 'active'
    ORDER BY
      membership.created_at ASC NULLS LAST,
      membership.id ASC
  `;

  const { rows } = await pool.query(query, [
    restaurantId,
    userId,
  ]);

  // The INNER JOIN to the active Owner/Administrator membership means
  // zero rows represents a missing or inaccessible restaurant.
  if (rows.length === 0) {
    return null;
  }

  // An authorized Administrator may have no Staff memberships. The
  // LEFT JOIN deliberately preserves the authorization row in that case.
  return rows
    .filter((row) => row.membership_id !== null)
    .map(toMembership);
}

// Retrieve a membership only when the actor may see it under the same
// restaurant-scoped read policy used by the roster operation.
export async function findAccessibleMembership(
  restaurantId,
  membershipId,
  userId,
) {
  const query = `
    SELECT
      ${MEMBERSHIP_SELECT}
    FROM public.restaurants AS restaurant
    INNER JOIN public.restaurant_memberships AS actor
      ON actor.restaurant_id = restaurant.id
      AND actor.user_id = $3
      AND actor.status = 'active'
      AND actor.role IN ('owner', 'administrator')
    INNER JOIN public.restaurant_memberships AS membership
      ON membership.restaurant_id = restaurant.id
      AND membership.id = $2
      AND (
        actor.role = 'owner'
        OR (
          actor.role = 'administrator'
          AND membership.role = 'staff'
        )
      )
    INNER JOIN public.users AS member_user
      ON member_user.id = membership.user_id
    WHERE restaurant.id = $1
      AND restaurant.status = 'active'
    LIMIT 1
  `;

  const { rows } = await pool.query(query, [
    restaurantId,
    membershipId,
    userId,
  ]);

  return rows[0] ? toMembership(rows[0]) : null;
}

const MEMBERSHIP_NOT_FOUND = Object.freeze({
  outcome: 'not_found',
});

const MEMBERSHIP_CONFLICT = Object.freeze({
  outcome: 'conflict',
});

// Serialize membership changes within one restaurant. The lock order is
// always restaurant -> actor membership -> target membership. This ensures
// that competing membership actions revalidate the actor and target after
// obtaining the restaurant lock.
async function withMembershipTransaction(operation) {
  const client = await pool.connect();

  let transactionStarted = false;
  let releaseError;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await operation(client);

    await client.query('COMMIT');
    transactionStarted = false;

    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        // Discard a connection whose transaction could not be rolled back.
        // Preserve the original operation error for the service layer.
        releaseError = rollbackError;
      }
    }

    throw error;
  } finally {
    client.release(releaseError);
  }
}

async function lockActiveRestaurant(client, restaurantId) {
  const { rows } = await client.query(
    `
      SELECT id
      FROM public.restaurants
      WHERE id = $1
        AND status = 'active'
      FOR UPDATE
    `,
    [restaurantId],
  );

  return rows[0] ?? null;
}

async function lockActiveManagingActor(
  client,
  restaurantId,
  actorUserId,
) {
  const { rows } = await client.query(
    `
      SELECT
        id,
        role
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
        AND user_id = $2
        AND status = 'active'
        AND role IN ('owner', 'administrator')
      FOR UPDATE
    `,
    [
      restaurantId,
      actorUserId,
    ],
  );

  return rows[0] ?? null;
}

async function lockTargetMembership(
  client,
  restaurantId,
  membershipId,
) {
  const { rows } = await client.query(
    `
      SELECT
        id,
        restaurant_id,
        user_id,
        role,
        status
      FROM public.restaurant_memberships
      WHERE restaurant_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [
      restaurantId,
      membershipId,
    ],
  );

  return rows[0] ?? null;
}

function canManageMembership(actorRole, targetRole) {
  if (targetRole !== 'administrator' && targetRole !== 'staff') {
    return false;
  }

  if (actorRole === 'owner') {
    return true;
  }

  return actorRole === 'administrator' && targetRole === 'staff';
}

async function loadMembership(
  client,
  restaurantId,
  membershipId,
) {
  const { rows } = await client.query(
    `
      SELECT
        ${MEMBERSHIP_SELECT}
      FROM public.restaurant_memberships AS membership
      INNER JOIN public.users AS member_user
        ON member_user.id = membership.user_id
      WHERE membership.restaurant_id = $1
        AND membership.id = $2
      LIMIT 1
    `,
    [
      restaurantId,
      membershipId,
    ],
  );

  return rows[0] ? toMembership(rows[0]) : null;
}

async function insertMembershipAuditEvent(
  client,
  {
    membershipId,
    actorUserId,
    actorRole,
    eventType,
    beforeRole,
    afterRole,
    beforeStatus,
    afterStatus,
    requestId,
  },
) {
  await client.query(
    `
      INSERT INTO public.restaurant_membership_audit_events (
        membership_id,
        actor_user_id,
        actor_role,
        event_type,
        before_role,
        after_role,
        before_status,
        after_status,
        request_id
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9
      )
    `,
    [
      membershipId,
      actorUserId,
      actorRole,
      eventType,
      beforeRole,
      afterRole,
      beforeStatus,
      afterStatus,
      requestId,
    ],
  );
}

// Add an existing user directly as an active member. Email lookup occurs
// only after tenant and actor authorization, and a missing user is concealed
// with the same result used for an inaccessible restaurant.
export async function createAccessibleMembership({
  restaurantId,
  actorUserId,
  email,
  role,
  requestId,
}) {
  return withMembershipTransaction(async (client) => {
    const restaurant = await lockActiveRestaurant(
      client,
      restaurantId,
    );

    if (!restaurant) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const actor = await lockActiveManagingActor(
      client,
      restaurantId,
      actorUserId,
    );

    if (!actor) {
      return MEMBERSHIP_NOT_FOUND;
    }

    if (
      role !== 'administrator' &&
      role !== 'staff'
    ) {
      return MEMBERSHIP_NOT_FOUND;
    }

    if (
      actor.role === 'administrator' &&
      role !== 'staff'
    ) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const userResult = await client.query(
      `
        SELECT id
        FROM public.users
        WHERE email = $1
        LIMIT 1
      `,
      [normalizedEmail],
    );

    const targetUser = userResult.rows[0];

    if (!targetUser) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const membershipResult = await client.query(
      `
        INSERT INTO public.restaurant_memberships (
          restaurant_id,
          user_id,
          role,
          status,
          created_by_user_id,
          activated_at
        )
        VALUES (
          $1,
          $2,
          $3,
          'active',
          $4,
          CURRENT_TIMESTAMP
        )
        RETURNING id
      `,
      [
        restaurantId,
        targetUser.id,
        role,
        actorUserId,
      ],
    );

    const membershipId = membershipResult.rows[0].id;

    await insertMembershipAuditEvent(client, {
      membershipId,
      actorUserId,
      actorRole: actor.role,
      eventType: 'membership.added',
      beforeRole: null,
      afterRole: role,
      beforeStatus: null,
      afterStatus: 'active',
      requestId,
    });

    const membership = await loadMembership(
      client,
      restaurantId,
      membershipId,
    );

    return {
      outcome: 'success',
      membership,
    };
  });
}

// Only an active Owner may change a non-Owner member's role.
// Administrators cannot promote Staff or change Administrator access.
export async function updateAccessibleMembershipRole({
  restaurantId,
  membershipId,
  actorUserId,
  role,
  requestId,
}) {
  return withMembershipTransaction(async (client) => {
    const restaurant = await lockActiveRestaurant(
      client,
      restaurantId,
    );

    if (!restaurant) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const actor = await lockActiveManagingActor(
      client,
      restaurantId,
      actorUserId,
    );

    if (!actor || actor.role !== 'owner') {
      return MEMBERSHIP_NOT_FOUND;
    }

    const target = await lockTargetMembership(
      client,
      restaurantId,
      membershipId,
    );

    if (!target || !canManageMembership(actor.role, target.role)) {
      return MEMBERSHIP_NOT_FOUND;
    }

    if (target.status !== 'active' || target.role === role) {
      return MEMBERSHIP_CONFLICT;
    }

    if (role !== 'administrator' && role !== 'staff') {
      return MEMBERSHIP_NOT_FOUND;
    }

    await client.query(
      `
        UPDATE public.restaurant_memberships
        SET role = $3
        WHERE restaurant_id = $1
          AND id = $2
      `,
      [
        restaurantId,
        membershipId,
        role,
      ],
    );

    await insertMembershipAuditEvent(client, {
      membershipId,
      actorUserId,
      actorRole: actor.role,
      eventType: 'membership.role_changed',
      beforeRole: target.role,
      afterRole: role,
      beforeStatus: target.status,
      afterStatus: target.status,
      requestId,
    });

    const membership = await loadMembership(
      client,
      restaurantId,
      membershipId,
    );

    return {
      outcome: 'success',
      membership,
    };
  });
}

const MEMBERSHIP_LIFECYCLE_OPERATIONS = Object.freeze({
  suspend: Object.freeze({
    eventType: 'membership.suspended',
    allowedStatuses: ['active'],
    nextStatus: 'suspended',
    updateSql: `
      UPDATE public.restaurant_memberships
      SET
        status = 'suspended',
        suspended_at = CURRENT_TIMESTAMP
      WHERE restaurant_id = $1
        AND id = $2
    `,
  }),

  reactivate: Object.freeze({
    eventType: 'membership.reactivated',
    allowedStatuses: ['suspended', 'revoked'],
    nextStatus: 'active',
    updateSql: `
      UPDATE public.restaurant_memberships
      SET
        status = 'active',
        activated_at = CURRENT_TIMESTAMP
      WHERE restaurant_id = $1
        AND id = $2
    `,
  }),

  revoke: Object.freeze({
    eventType: 'membership.revoked',
    allowedStatuses: ['active', 'suspended'],
    nextStatus: 'revoked',
    updateSql: `
      UPDATE public.restaurant_memberships
      SET
        status = 'revoked',
        revoked_at = CURRENT_TIMESTAMP
      WHERE restaurant_id = $1
        AND id = $2
    `,
  }),
});

async function transitionAccessibleMembership({
  restaurantId,
  membershipId,
  actorUserId,
  requestId,
  operationName,
}) {
  const operation = MEMBERSHIP_LIFECYCLE_OPERATIONS[operationName];

  if (!operation) {
    throw new TypeError('Unsupported membership lifecycle operation.');
  }

  return withMembershipTransaction(async (client) => {
    const restaurant = await lockActiveRestaurant(
      client,
      restaurantId,
    );

    if (!restaurant) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const actor = await lockActiveManagingActor(
      client,
      restaurantId,
      actorUserId,
    );

    if (!actor) {
      return MEMBERSHIP_NOT_FOUND;
    }

    const target = await lockTargetMembership(
      client,
      restaurantId,
      membershipId,
    );

    if (!target || !canManageMembership(actor.role, target.role)) {
      return MEMBERSHIP_NOT_FOUND;
    }

    if (!operation.allowedStatuses.includes(target.status)) {
      return MEMBERSHIP_CONFLICT;
    }

    await client.query(
      operation.updateSql,
      [
        restaurantId,
        membershipId,
      ],
    );

    await insertMembershipAuditEvent(client, {
      membershipId,
      actorUserId,
      actorRole: actor.role,
      eventType: operation.eventType,
      beforeRole: target.role,
      afterRole: target.role,
      beforeStatus: target.status,
      afterStatus: operation.nextStatus,
      requestId,
    });

    const membership = await loadMembership(
      client,
      restaurantId,
      membershipId,
    );

    return {
      outcome: 'success',
      membership,
    };
  });
}

export async function suspendAccessibleMembership(input) {
  return transitionAccessibleMembership({
    ...input,
    operationName: 'suspend',
  });
}

export async function reactivateAccessibleMembership(input) {
  return transitionAccessibleMembership({
    ...input,
    operationName: 'reactivate',
  });
}

export async function revokeAccessibleMembership(input) {
  return transitionAccessibleMembership({
    ...input,
    operationName: 'revoke',
  });
}
