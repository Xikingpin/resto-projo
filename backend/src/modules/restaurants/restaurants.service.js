import { ApiError } from '../../errors/api-error.js';

import {
  createRestaurantWithOwner as createRestaurantWithOwnerRepository,
  listAccessibleRestaurants,
  findAccessibleRestaurant,
  updateAccessibleRestaurant,
  archiveOwnedRestaurant,
} from './restaurants.repository.js';

// Application-level errors contain only safe, public-facing information.
// Database messages, constraint names, and SQL details are never returned.
export class RestaurantServiceError extends ApiError {
  constructor(status, code, message) {
    super(status, code, message);
    this.name = 'RestaurantServiceError';
  }
}

function translateDatabaseError(error) {
  switch (error?.code) {
    case '23503':
      return new RestaurantServiceError(
        409,
        'RESTAURANT_REFERENCE_CONFLICT',
        'The restaurant operation conflicts with an existing relationship.',
      );

    case '23505':
      return new RestaurantServiceError(
        409,
        'RESTAURANT_CONFLICT',
        'The restaurant operation conflicts with an existing record.',
      );

    case '23502':
    case '23514':
      return new RestaurantServiceError(
        400,
        'INVALID_RESTAURANT_DATA',
        'The supplied restaurant data is invalid.',
      );

    default:
      return error;
  }
}

async function executeRepositoryOperation(operation) {
  try {
    return await operation();
  } catch (error) {
    throw translateDatabaseError(error);
  }
}

function restaurantNotFound() {
  return new RestaurantServiceError(
    404,
    'RESTAURANT_NOT_FOUND',
    'The requested restaurant was not found.',
  );
}

// Create a restaurant and its initial Owner membership.
// userId must come from trusted authenticated server-side context.
export async function createRestaurant({ name, userId }) {
  const result = await executeRepositoryOperation(
    () => createRestaurantWithOwnerRepository({
      name,
      userId,
    }),
  );

  return {
    ...result.restaurant,
    membership_role: result.membership.role,
  };
}

// Return the restaurants accessible to the authenticated user.
export async function listRestaurants(userId) {
  return executeRepositoryOperation(
    () => listAccessibleRestaurants(userId),
  );
}

// Return an authorized restaurant or the same not-found error used
// when the restaurant does not exist.
export async function getRestaurant(restaurantId, userId) {
  const restaurant = await executeRepositoryOperation(
    () => findAccessibleRestaurant(restaurantId, userId),
  );

  if (!restaurant) {
    throw restaurantNotFound();
  }

  return restaurant;
}

// Only active Owners and Administrators can update ordinary settings.
// The repository enforces that authorization in the update statement.
export async function updateRestaurant({
  restaurantId,
  userId,
  name,
}) {
  const restaurant = await executeRepositoryOperation(
    () => updateAccessibleRestaurant(
      restaurantId,
      userId,
      name,
    ),
  );

  if (!restaurant) {
    throw restaurantNotFound();
  }

  return restaurant;
}

// Only an active Owner may archive an active restaurant.
// Archival retains the restaurant and membership records.
export async function archiveRestaurant(restaurantId, userId) {
  const restaurant = await executeRepositoryOperation(
    () => archiveOwnedRestaurant(restaurantId, userId),
  );

  if (!restaurant) {
    throw restaurantNotFound();
  }

  return restaurant;
}
