import { randomBytes } from 'node:crypto';
import { Router } from 'express';

import { env } from '../../config/env.js';

import {
  loginSchema,
  registrationSchema,
} from './auth.schemas.js';

import {
  authenticateUser,
  registerUser,
  RegistrationError,
  AuthenticationError,
} from './auth.service.js';

import {
  clearSessionCookie,
  requireAuthenticatedSession,
  requireCsrfToken,
} from './session.auth.js';

const router = Router();

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

// Registration.
router.post('/register', async (req, res, next) => {
  const validation = registrationSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The registration details are invalid.',
      },
    });
  }

  try {
    const user = await registerUser(validation.data);

    return res.status(201).json({
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return res.status(409).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    return next(error);
  }
});

// Login and establish a new authenticated session.
router.post('/login', async (req, res, next) => {
  const validation = loginSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The login details are invalid.',
      },
    });
  }

  try {
    const user = await authenticateUser(validation.data);

    // Regenerate the session identifier after authentication
    // to prevent session fixation.
    await regenerateSession(req);

    const now = Date.now();

    req.session.userId = user.id;
    req.session.authenticatedAt = now;
    req.session.absoluteExpiresAt =
      now + env.session.absoluteTimeoutMs;

    // Synchronizer CSRF token. The browser stores this separately
    // from the HttpOnly session cookie.
    req.session.csrfToken = randomBytes(32).toString('hex');

    req.session.cookie.maxAge = env.session.idleTimeoutMs;

    // Persist before responding, so subsequent requests can use it.
    await saveSession(req);

    return res.status(200).json({
      data: {
        user,
        csrf_token: req.session.csrfToken,
      },
    });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return res.status(401).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    return next(error);
  }
});

// Retrieve the currently authenticated user and CSRF token.
router.get(
  '/session',
  requireAuthenticatedSession,
  (req, res) => {
    return res.status(200).json({
      data: {
        user: req.authenticatedUser,
        csrf_token: req.session.csrfToken,
      },
    });
  },
);

// Destroy the server-side session.
// Logout is a state-changing operation and requires a CSRF token.
router.post(
  '/logout',
  requireAuthenticatedSession,
  requireCsrfToken,
  (req, res, next) => {
    req.session.destroy((error) => {
      if (error) {
        return next(error);
      }

      clearSessionCookie(res);

      return res.status(200).json({
        data: {
          status: 'logged_out',
        },
      });
    });
  },
);

export default router;
