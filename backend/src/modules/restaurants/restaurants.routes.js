import { Router } from 'express';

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
  RestaurantServiceError,
  createRestaurant,
  listRestaurants,
  getRestaurant,
  updateRestaurant,
  archiveRestaurant,
} from './restaurants.service.js';

const router = Router();

function sendValidationError(res, message) {
  return res.status(400).json({
    error: {
      code: 'VALIDATION_ERROR',
      message,
    },
  });
}

function handleServiceError(error, res, next) {
  if (error instanceof RestaurantServiceError) {
    return res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  return next(error);
}

function parseRestaurantId(req, res) {
  const validation = restaurantIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    sendValidationError(
      res,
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
      return sendValidationError(
        res,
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
      return handleServiceError(error, res, next);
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
      return handleServiceError(error, res, next);
    }
  },
);

// Retrieve one restaurant visible to an active member.
router.get(
  '/:id',
  requireAuthenticatedSession,
  async (req, res, next) => {
    const restaurantId = parseRestaurantId(req, res);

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
      return handleServiceError(error, res, next);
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
    const restaurantId = parseRestaurantId(req, res);

    if (!restaurantId) {
      return;
    }

    const validation = updateRestaurantSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(
        res,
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
      return handleServiceError(error, res, next);
    }
  },
);

// DELETE means logical archival. Only an active Owner may perform it.
router.delete(
  '/:id',
  requireAuthenticatedSession,
  requireCsrfToken,
  async (req, res, next) => {
    const restaurantId = parseRestaurantId(req, res);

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
      return handleServiceError(error, res, next);
    }
  },
);

export default router;