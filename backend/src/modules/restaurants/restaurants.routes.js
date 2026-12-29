import { Router } from 'express';

import { ApiError } from '../../errors/api-error.js';

import {
  requireAuthenticatedSession,
  requireCsrfToken,
} from '../auth/session.auth.js';

import {
  createRestaurantSchema,
  updateRestaurantSchema,
  restaurantIdParamsSchema,
} from './restaurants.schemas.js';

import {
  createRestaurant,
  listRestaurants,
  getRestaurant,
  updateRestaurant,
  archiveRestaurant,
} from './restaurants.service.js';

import membershipsRouter from '../memberships/memberships.routes.js';

const router = Router();

function forwardValidationError(next, message) {
  return next(
    new ApiError(
      400,
      'VALIDATION_ERROR',
      message,
    ),
  );
}



function parseRestaurantId(req, next) {
  const validation = restaurantIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    forwardValidationError(
      next,
      'The restaurant identifier is invalid.',
    );

    return null;
  }

  return validation.data.id;
}

// Create a restaurant and its initial active Owner membership.
// Identity always comes from the authenticated server-side session.
router.post(
  '/',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const validation = createRestaurantSchema.safeParse(req.body);

    if (!validation.success) {
      return forwardValidationError(
        next,
        'The restaurant details are invalid.',
      );
    }

    try {
      const restaurant = await createRestaurant({
        name: validation.data.name,
        userId: req.authenticatedUser.id,
      });

      return res.status(201).json({
        data: {
          restaurant,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// List restaurants accessible to the authenticated user.
router.get(
  '/',
  requireAuthenticatedSession,
  async (req, res, next) => {
    try {
      const restaurants = await listRestaurants(
        req.authenticatedUser.id,
      );

      return res.status(200).json({
        data: {
          restaurants,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Manage memberships within the selected restaurant.
// The child router receives restaurantId through mergeParams.
router.use('/:restaurantId/memberships', membershipsRouter);
// Retrieve one restaurant visible to an active member.
router.get(
  '/:id',
  requireAuthenticatedSession,
  async (req, res, next) => {
    const restaurantId = parseRestaurantId(req, next);

    if (!restaurantId) {
      return;
    }

    try {
      const restaurant = await getRestaurant(
        restaurantId,
        req.authenticatedUser.id,
      );

      return res.status(200).json({
        data: {
          restaurant,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Update ordinary restaurant settings.
// The service and repository enforce Owner/Administrator permissions.
router.patch(
  '/:id',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const restaurantId = parseRestaurantId(req, next);

    if (!restaurantId) {
      return;
    }

    const validation = updateRestaurantSchema.safeParse(req.body);

    if (!validation.success) {
      return forwardValidationError(
        next,
        'The restaurant details are invalid.',
      );
    }

    try {
      const restaurant = await updateRestaurant({
        restaurantId,
        userId: req.authenticatedUser.id,
        name: validation.data.name,
      });

      return res.status(200).json({
        data: {
          restaurant,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

// DELETE means logical archival. Only an active Owner may perform it.
router.delete(
  '/:id',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const restaurantId = parseRestaurantId(req, next);

    if (!restaurantId) {
      return;
    }

    try {
      const restaurant = await archiveRestaurant(
        restaurantId,
        req.authenticatedUser.id,
      );

      return res.status(200).json({
        data: {
          restaurant,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

export default router;
