import { timingSafeEqual } from 'node:crypto';

import { env } from '../../config/env.js';
import { ApiError } from '../../errors/api-error.js';
import { findUserById } from '../users/users.repository.js';

export function clearSessionCookie(res) {
  res.clearCookie(env.session.cookieName, {
    httpOnly: true,
    secure: env.session.secureCookies,
    sameSite: 'lax',
    path: '/',
  });
}

function rejectAuthentication(req, res, next) {
  const respond = () => {
    clearSessionCookie(res);

    return next(
      new ApiError(
        401,
        'UNAUTHENTICATED',
        'Authentication is required.',
      ),
    );
  };

  if (!req.session) {
    return respond();
  }

  req.session.destroy((error) => {
    if (error) {
      return next(error);
    }

    return respond();
  });
}

export async function requireAuthenticatedSession(req, res, next) {
  if (
    !req.session ||
    typeof req.session.userId !== 'string'
  ) {
    return rejectAuthentication(req, res, next);
  }

  const absoluteExpiresAt = req.session.absoluteExpiresAt;

  if (
    !Number.isSafeInteger(absoluteExpiresAt) ||
    absoluteExpiresAt <= Date.now()
  ) {
    return rejectAuthentication(req, res, next);
  }

  try {
    const user = await findUserById(req.session.userId);

    if (!user) {
      return rejectAuthentication(req, res, next);
    }

    const remainingLifetime = absoluteExpiresAt - Date.now();

    if (remainingLifetime <= 0) {
      return rejectAuthentication(req, res, next);
    }

    // Refresh the idle timeout without ever extending the
    // session beyond its original absolute expiration.
    req.session.cookie.maxAge = Math.min(
      env.session.idleTimeoutMs,
      remainingLifetime,
    );

    req.authenticatedUser = user;

    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireCsrfToken(req, res, next) {
  const expected = req.session?.csrfToken;
  const received = req.get('x-csrf-token');

  if (
    typeof expected !== 'string' ||
    typeof received !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(expected) ||
    !/^[a-f0-9]{64}$/i.test(received)
  ) {
    return next(
      new ApiError(
        403,
        'CSRF_TOKEN_INVALID',
        'The request could not be verified.',
      ),
    );
  }

  const expectedBuffer = Buffer.from(expected, 'hex');
  const receivedBuffer = Buffer.from(received, 'hex');

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    return next(
      new ApiError(
        403,
        'CSRF_TOKEN_INVALID',
        'The request could not be verified.',
      ),
    );
  }

  return next();
}
