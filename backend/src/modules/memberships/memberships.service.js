import { ApiError } from '../../errors/api-error.js';

import {
  listAccessibleMemberships,
  findAccessibleMembership,
  createAccessibleMembership,
  updateAccessibleMembershipRole,
  suspendAccessibleMembership,
  reactivateAccessibleMembership,
  revokeAccessibleMembership,
} from './memberships.repository.js';

export class MembershipServiceError extends ApiError {
  constructor(status, code, message) {
    super(status, code, message);
    this.name = 'MembershipServiceError';
  }
}

function membershipNotFound() {
  return new MembershipServiceError(
    404,
    'MEMBERSHIP_NOT_FOUND',
    'The requested restaurant or membership was not found.',
  );
}

function membershipConflict() {
  return new MembershipServiceError(
    409,
    'MEMBERSHIP_CONFLICT',
    'The membership operation conflicts with its current state.',
  );
}

function translateDatabaseError(error) {
  // Only the known restaurant/user uniqueness constraint represents an
  // expected duplicate-membership conflict. Do not turn unrelated unique
  // violations, including audit integrity failures, into client errors.
  if (
    error?.code === '23505' &&
    error?.constraint === 'restaurant_memberships_restaurant_user_unique'
  ) {
    return new MembershipServiceError(
      409,
      'MEMBERSHIP_CONFLICT',
      'The user already has a membership in this restaurant.',
    );
  }

  // A user account could disappear between lookup and the membership
  // insert. Keep that expected relationship race safe and non-enumerating.
  if (
    error?.code === '23503' &&
    error?.constraint === 'restaurant_memberships_user_id_fkey'
  ) {
    return membershipNotFound();
  }

  // Unexpected check, not-null, audit, connection and transaction failures
  // remain unexpected errors for centralized sanitized HTTP handling.
  return error;
}

async function executeRepositoryOperation(operation) {
  try {
    return await operation();
  } catch (error) {
    throw translateDatabaseError(error);
  }
}

function resolveMutationResult(result) {
  if (result?.outcome === 'not_found') {
    throw membershipNotFound();
  }

  if (result?.outcome === 'conflict') {
    throw membershipConflict();
  }

  if (
    result?.outcome !== 'success' ||
    !result.membership
  ) {
    throw new Error('The membership repository returned an invalid result.');
  }

  return result.membership;
}

// Return a role-scoped restaurant roster.
export async function listMemberships(restaurantId, userId) {
  const memberships = await executeRepositoryOperation(
    () => listAccessibleMemberships(restaurantId, userId),
  );

  if (memberships === null) {
    throw membershipNotFound();
  }

  return memberships;
}

// Return a membership visible under the same restaurant-scoped policy.
export async function getMembership(
  restaurantId,
  membershipId,
  userId,
) {
  const membership = await executeRepositoryOperation(
    () => findAccessibleMembership(
      restaurantId,
      membershipId,
      userId,
    ),
  );

  if (!membership) {
    throw membershipNotFound();
  }

  return membership;
}

// Add an existing account to the requested restaurant.
export async function createMembership(input) {
  const result = await executeRepositoryOperation(
    () => createAccessibleMembership(input),
  );

  return resolveMutationResult(result);
}

// Change an active non-Owner membership's role.
export async function updateMembershipRole(input) {
  const result = await executeRepositoryOperation(
    () => updateAccessibleMembershipRole(input),
  );

  return resolveMutationResult(result);
}

// Suspend an active non-Owner membership.
export async function suspendMembership(input) {
  const result = await executeRepositoryOperation(
    () => suspendAccessibleMembership(input),
  );

  return resolveMutationResult(result);
}

// Reactivate a suspended or revoked non-Owner membership.
export async function reactivateMembership(input) {
  const result = await executeRepositoryOperation(
    () => reactivateAccessibleMembership(input),
  );

  return resolveMutationResult(result);
}

// Revoke an active or suspended non-Owner membership without deleting it.
export async function revokeMembership(input) {
  const result = await executeRepositoryOperation(
    () => revokeAccessibleMembership(input),
  );

  return resolveMutationResult(result);
}
