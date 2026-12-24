import pool from '../../database/pool.js';

const RESTAURANT_FIELDS = `
  r.id,
  r.name,
  r.status,
  r.created_at,
  r.updated_at,
  membership.role AS membership_role
`;

// Create the restaurant and its initial Owner membership atomically.
// The caller must supply the authenticated user's ID from trusted
// server-side session context, never from the request body.
export async function createRestaurantWithOwner({ name, userId }) {
  const client = await pool.connect();

  let transactionStarted = false;
  let releaseError;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const restaurantResult = await client.query(
      `
        INSERT INTO public.restaurants (
          name,
          status,
          created_by_user_id
        )
        VALUES ($1, 'active', $2)
        RETURNING
          id,
          name,
          status,
          created_at,
          updated_at
      `,
      [name, userId],
    );

    const restaurant = restaurantResult.rows[0];

    const membershipResult = await client.query(
      `
        INSERT INTO public.restaurant_memberships (
          restaurant_id,
          user_id,
          role,
          status,
          created_by_user_id
        )
        VALUES ($1, $2, 'owner', 'active', $2)
        RETURNING
          id,
          restaurant_id,
          user_id,
          role,
          status,
          created_at,
          updated_at
      `,
      [restaurant.id, userId],
    );

    const membership = membershipResult.rows[0];

    await client.query('COMMIT');
    transactionStarted = false;

    return {
      restaurant,
      membership,
    };
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        // Discard a connection whose transaction could not be rolled back.
        // Preserve the original operation error for the caller.
        releaseError = rollbackError;
      }
    }

    throw error;
  } finally {
    client.release(releaseError);
  }
}

// List only active restaurants where the requesting user has an
// active membership. Restaurant names and roles are returned without
// exposing global user credentials or unrelated membership records.
export async function listAccessibleRestaurants(userId) {
  const query = `
    SELECT
      ${RESTAURANT_FIELDS}
    FROM public.restaurants AS r
    INNER JOIN public.restaurant_memberships AS membership
      ON membership.restaurant_id = r.id
    WHERE membership.user_id = $1
      AND membership.status = 'active'
      AND r.status = 'active'
    ORDER BY r.created_at DESC, r.id ASC
  `;

  const { rows } = await pool.query(query, [userId]);

  return rows;
}

// Return null for nonexistent, inaccessible, suspended, or archived
// restaurants. This allows the service layer to use one consistent
// not-found response without disclosing tenant existence.
export async function findAccessibleRestaurant(restaurantId, userId) {
  const query = `
    SELECT
      ${RESTAURANT_FIELDS}
    FROM public.restaurants AS r
    INNER JOIN public.restaurant_memberships AS membership
      ON membership.restaurant_id = r.id
    WHERE r.id = $1
      AND membership.user_id = $2
      AND membership.status = 'active'
      AND r.status = 'active'
    LIMIT 1
  `;

  const { rows } = await pool.query(query, [
    restaurantId,
    userId,
  ]);

  return rows[0] ?? null;
}
// Update an active restaurant only when the authenticated user has
// an active Owner or Administrator membership.
// Authorization and mutation are part of the same SQL statement.
export async function updateAccessibleRestaurant(
  restaurantId,
  userId,
  name,
) {
  const query = `
    UPDATE public.restaurants AS r
    SET name = $3
    FROM public.restaurant_memberships AS membership
    WHERE r.id = $1
      AND r.status = 'active'
      AND membership.restaurant_id = r.id
      AND membership.user_id = $2
      AND membership.status = 'active'
      AND membership.role IN ('owner', 'administrator')
    RETURNING
      r.id,
      r.name,
      r.status,
      r.created_at,
      r.updated_at,
      membership.role AS membership_role
  `;

  const { rows } = await pool.query(query, [
    restaurantId,
    userId,
    name,
  ]);

  return rows[0] ?? null;
}

// Archive is a logical lifecycle transition, not physical deletion.
// Only the active Owner may archive an active restaurant.
// Memberships and historical business records remain untouched.
export async function archiveOwnedRestaurant(
  restaurantId,
  userId,
) {
  const query = `
    UPDATE public.restaurants AS r
    SET status = 'archived'
    FROM public.restaurant_memberships AS membership
    WHERE r.id = $1
      AND r.status = 'active'
      AND membership.restaurant_id = r.id
      AND membership.user_id = $2
      AND membership.status = 'active'
      AND membership.role = 'owner'
    RETURNING
      r.id,
      r.name,
      r.status,
      r.created_at,
      r.updated_at,
      membership.role AS membership_role
  `;

  const { rows } = await pool.query(query, [
    restaurantId,
    userId,
  ]);

  return rows[0] ?? null;
}