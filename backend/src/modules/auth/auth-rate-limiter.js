import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

import {
  RateLimiterPostgres,
  RateLimiterRes,
} from 'rate-limiter-flexible';

import { env } from '../../config/env.js';
import pool from '../../database/pool.js';
import { logger } from '../../logging/logger.js';

const RATE_LIMIT_TABLE = 'auth_rate_limits';
const RATE_LIMIT_SCHEMA = 'public';

const RATE_LIMIT_HMAC_KEY = createHmac(
  'sha256',
  Buffer.from(env.session.secret, 'hex'),
)
  .update('resto-projo/auth-rate-limit-key/v1')
  .digest();

const LOGIN_IP_POLICY = env.authRateLimits.loginIp;
const REGISTRATION_IP_POLICY = env.authRateLimits.registrationIp;
const LOGIN_FAILURE_POLICY = env.authRateLimits.loginFailure;

export class AuthRateLimitUnavailableError extends Error {
  constructor() {
    super('Authentication rate limiting is temporarily unavailable.');
    this.name = 'AuthRateLimitUnavailableError';
  }
}

function createLimiter({
  keyPrefix,
  policy,
  clearExpiredByTimeout = false,
}) {
  return new RateLimiterPostgres({
    storeClient: pool,
    tableName: RATE_LIMIT_TABLE,
    schemaName: RATE_LIMIT_SCHEMA,
    tableCreated: true,
    clearExpiredByTimeout,
    keyPrefix,
    points: policy.points,
    duration: policy.durationSeconds,
  });
}

// One cleanup timer per application process. Tests do not start the timer.
const loginIpLimiter = createLimiter({
  keyPrefix: 'auth:login:ip:v1',
  policy: LOGIN_IP_POLICY,
  clearExpiredByTimeout: process.env.NODE_ENV !== 'test',
});

const registrationIpLimiter = createLimiter({
  keyPrefix: 'auth:registration:ip:v1',
  policy: REGISTRATION_IP_POLICY,
});

const loginFailureLimiter = createLimiter({
  keyPrefix: 'auth:login:failure:v1',
  policy: LOGIN_FAILURE_POLICY,
});

function normalizeClientIp(ip) {
  if (typeof ip !== 'string' || isIP(ip) === 0) {
    throw new AuthRateLimitUnavailableError();
  }

  // Express may represent an IPv4 socket address as IPv4-mapped IPv6.
  const mappedIpv4 = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);

  if (mappedIpv4 && isIP(mappedIpv4[1]) === 4) {
    return mappedIpv4[1];
  }

  return ip;
}

function getClientIp(req) {
  return normalizeClientIp(req.ip);
}

function createProtectedKey(purpose, identifier) {
  return createHmac('sha256', RATE_LIMIT_HMAC_KEY)
    .update(purpose)
    .update('\0')
    .update(identifier)
    .digest('hex');
}

function createIpKey(req, purpose) {
  return createProtectedKey(purpose, getClientIp(req));
}

function createLoginFailureKey(req, email) {
  if (typeof email !== 'string' || email.trim() === '') {
    throw new AuthRateLimitUnavailableError();
  }

  const identifier = [
    getClientIp(req),
    email.trim().toLowerCase(),
  ].join('\0');

  return createProtectedKey('login-failure', identifier);
}

async function runStoreOperation(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      throw error;
    }

    // Log only a stable event. Never attach database or request details.
    logger.error(
      { event: 'auth.rate_limit.storage_failed' },
      'Authentication rate-limit storage operation failed.',
    );

    throw new AuthRateLimitUnavailableError();
  }
}

function sendRateLimitExceeded(res, msBeforeNext) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil(
      (Number.isFinite(msBeforeNext) ? msBeforeNext : 1000) / 1000,
    ),
  );

  return res
    .set('Retry-After', String(retryAfterSeconds))
    .set('Cache-Control', 'no-store')
    .status(429)
    .json({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.',
      },
    });
}

export function sendRateLimitUnavailable(res) {
  return res
    .set('Cache-Control', 'no-store')
    .status(503)
    .json({
      error: {
        code: 'AUTHENTICATION_TEMPORARILY_UNAVAILABLE',
        message: 'Authentication is temporarily unavailable. Please try again later.',
      },
    });
}

export function sendRateLimitExceededResponse(res, rateLimitResult) {
  return sendRateLimitExceeded(res, rateLimitResult.msBeforeNext);
}

function createIpRateLimitMiddleware(limiter, purpose) {
  return async (req, res, next) => {
    try {
      const key = createIpKey(req, purpose);

      await runStoreOperation(() => limiter.consume(key));

      return next();
    } catch (error) {
      if (error instanceof RateLimiterRes) {
        return sendRateLimitExceeded(res, error.msBeforeNext);
      }

      if (!(error instanceof AuthRateLimitUnavailableError)) {
        logger.error(
          { event: 'auth.rate_limit.request_failed', purpose },
          'Authentication rate-limit request could not be processed.',
        );
      }

      return sendRateLimitUnavailable(res);
    }
  };
}

export const limitLoginByIp = createIpRateLimitMiddleware(
  loginIpLimiter,
  'login-ip',
);

export const limitRegistrationByIp = createIpRateLimitMiddleware(
  registrationIpLimiter,
  'registration-ip',
);

// Atomically reserve a per-IP/email login attempt before password verification.
// Invalid credentials retain the point. Successful authentication clears it.
export async function consumeLoginAttempt(req, email) {
  const key = createLoginFailureKey(req, email);

  try {
    await runStoreOperation(
      () => loginFailureLimiter.consume(key),
    );

    return null;
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      return error;
    }

    throw error;
  }
}

// Refund only the reservation for an attempt that was not verified.
// Previously recorded invalid-password attempts must remain in the counter.
export async function releaseLoginAttempt(req, email) {
  const key = createLoginFailureKey(req, email);

  await runStoreOperation(
    () => loginFailureLimiter.reward(key, 1),
  );
}

export async function clearLoginFailureCounter(req, email) {
  const key = createLoginFailureKey(req, email);

  await runStoreOperation(
    () => loginFailureLimiter.delete(key),
  );
}
