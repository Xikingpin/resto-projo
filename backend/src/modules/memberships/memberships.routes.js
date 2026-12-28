import { Router } from 'express';

import { ApiError } from '../../errors/api-error.js';

import {
  requireAuthenticatedSession,
  requireCsrfToken,
} from '../auth/session.auth.js';

import {
  membershipListParamsSchema,
  membershipItemParamsSchema,
  createMembershipSchema,
  updateMembershipRoleSchema,
  membershipActionBodySchema,
} from './memberships.schemas.js';

import {
  listMemberships,
  getMembership,
  createMembership,
  updateMembershipRole,
  suspendMembership,
  reactivateMembership,
  revokeMembership,
} from './memberships.service.js';

// The parent restaurant router supplies restaurantId through mergeParams.
const router = Router({ mergeParams: true });

function forwardValidationError(next, message) {
  return next(
    new ApiError(
      400,
      'VALIDATION_ERROR',
      message,
    ),
  );
}

function parseMembershipParams(schema, req, next) {
  const validation = schema.safeParse(req.params);

  if (!validation.success) {
    forwardValidationError(
      next,
      'The restaurant or membership identifier is invalid.',
    );

    return null;
  }

  return validation.data;
}

function parseMembershipBody(schema, req, next, message) {
  const validation = schema.safeParse(req.body);

  if (!validation.success) {
    forwardValidationError(next, message);

    return null;
  }

  return validation.data;
}

// List memberships visible to the authenticated Owner or Administrator.
router.get(
  '/',
  requireAuthenticatedSession,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipListParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    try {
      const memberships = await listMemberships(
        params.restaurantId,
        req.authenticatedUser.id,
      );

      return res.status(200).json({
        data: {
          memberships,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Add an existing account to this restaurant.
router.post(
  '/',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipListParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    const body = parseMembershipBody(
      createMembershipSchema,
      req,
      next,
      'The membership details are invalid.',
    );

    if (!body) {
      return;
    }

    try {
      const membership = await createMembership({
        restaurantId: params.restaurantId,
        actorUserId: req.authenticatedUser.id,
        email: body.email,
        role: body.role,
        requestId: req.id,
      });

      return res.status(201).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Retrieve a membership visible under the restaurant's read policy.
router.get(
  '/:membershipId',
  requireAuthenticatedSession,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipItemParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    try {
      const membership = await getMembership(
        params.restaurantId,
        params.membershipId,
        req.authenticatedUser.id,
      );

      return res.status(200).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Change the role of an active non-Owner membership.
router.patch(
  '/:membershipId',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipItemParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    const body = parseMembershipBody(
      updateMembershipRoleSchema,
      req,
      next,
      'The membership role is invalid.',
    );

    if (!body) {
      return;
    }

    try {
      const membership = await updateMembershipRole({
        restaurantId: params.restaurantId,
        membershipId: params.membershipId,
        actorUserId: req.authenticatedUser.id,
        role: body.role,
        requestId: req.id,
      });

      return res.status(200).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Suspend an active non-Owner membership.
router.post(
  '/:membershipId/suspend',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipItemParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    const body = parseMembershipBody(
      membershipActionBodySchema,
      req,
      next,
      'The membership action body is invalid.',
    );

    if (!body) {
      return;
    }

    try {
      const membership = await suspendMembership({
        restaurantId: params.restaurantId,
        membershipId: params.membershipId,
        actorUserId: req.authenticatedUser.id,
        requestId: req.id,
      });

      return res.status(200).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Reactivate a suspended or revoked non-Owner membership.
router.post(
  '/:membershipId/reactivate',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipItemParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    const body = parseMembershipBody(
      membershipActionBodySchema,
      req,
      next,
      'The membership action body is invalid.',
    );

    if (!body) {
      return;
    }

    try {
      const membership = await reactivateMembership({
        restaurantId: params.restaurantId,
        membershipId: params.membershipId,
        actorUserId: req.authenticatedUser.id,
        requestId: req.id,
      });

      return res.status(200).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// DELETE performs a logical revocation; it never deletes the membership row.
router.delete(
  '/:membershipId',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const params = parseMembershipParams(
      membershipItemParamsSchema,
      req,
      next,
    );

    if (!params) {
      return;
    }

    const body = parseMembershipBody(
      membershipActionBodySchema,
      req,
      next,
      'The membership action body is invalid.',
    );

    if (!body) {
      return;
    }

    try {
      const membership = await revokeMembership({
        restaurantId: params.restaurantId,
        membershipId: params.membershipId,
        actorUserId: req.authenticatedUser.id,
        requestId: req.id,
      });

      return res.status(200).json({
        data: {
          membership,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

export default router;
