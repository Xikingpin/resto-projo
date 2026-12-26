import { randomBytes } from 'node:crypto';
import { Router } from 'express';

import { env } from '../../config/env.js';
import { Argon2CapacityError } from './argon2-work-queue.js';

import {
  consumeLoginAttempt,
  releaseLoginAttempt,
  clearLoginFailureCounter,
  sendRateLimitExceededResponse,
  sendRateLimitUnavailable,
} from './auth-rate-limiter.js';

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
    if (error instanceof Argon2CapacityError) {
      return sendRateLimitUnavailable(res);
    }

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

  // Atomically reserve an attempt before expensive password verification.
  // Concurrent requests for this IP/email pair cannot all pass a read-then-write check.
  let attemptLimit;

  try {
    attemptLimit = await consumeLoginAttempt(
      req,
      validation.data.email,
    );
  } catch {
    return sendRateLimitUnavailable(res);
  }

  if (attemptLimit) {
    return sendRateLimitExceededResponse(res, attemptLimit);
  }

  let user;

  try {
    user = await authenticateUser(validation.data);
  } catch (error) {
    if (error instanceof AuthenticationError) {
      // The attempt was already consumed. Keep it for invalid credentials.
      return res.status(401).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    // Infrastructure errors and Argon2 capacity rejection are not
    // incorrect-password attempts. Refund only this reservation so
    // previous failed-password attempts remain counted.
    try {
      await releaseLoginAttempt(req, validation.data.email);
    } catch {
      return sendRateLimitUnavailable(res);
    }

    if (error instanceof Argon2CapacityError) {
      return sendRateLimitUnavailable(res);
    }

    return next(error);
  }

  // A verified login clears the per-IP/email failed-attempt counter.
  try {
    await clearLoginFailureCounter(req, validation.data.email);
  } catch {
    return sendRateLimitUnavailable(res);
  }

  try {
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
  } catch (error) {
    return next(error);
  }

  return res.status(200).json({
    data: {
      user,
      csrf_token: req.session.csrfToken,
    },
  });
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
