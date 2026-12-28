import helmet from 'helmet';
import { ApiError } from '../errors/api-error.js';

import { env } from '../config/env.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

const apiSecurityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'none'"],
      objectSrc: ["'none'"],
    },
  },
  referrerPolicy: {
    policy: 'no-referrer',
  },
  strictTransportSecurity: false,
  xFrameOptions: {
    action: 'deny',
  },
});

function parseOrigin(value, { referer = false } = {}) {
  if (typeof value !== 'string' || value.trim() === '' || value === 'null') {
    return null;
  }

  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (
    !ALLOWED_PROTOCOLS.has(parsed.protocol)
    || parsed.username !== ''
    || parsed.password !== ''
  ) {
    return null;
  }

  // Origin is a serialized origin, not a URL with a path or trailing slash.
  if (!referer && parsed.origin !== value) {
    return null;
  }

  return parsed.origin;
}

function requestSourceOrigin(req) {
  const origin = req.get('origin');

  if (origin !== undefined) {
    // An invalid explicit Origin must not be rescued by a valid Referer.
    return parseOrigin(origin);
  }

  return parseOrigin(req.get('referer'), { referer: true });
}

export function getStrictTransportSecurityHeader({ nodeEnv, requestIsSecure }) {
  if (nodeEnv !== 'production' || requestIsSecure !== true) {
    return null;
  }

  // Do not extend HSTS to unverified subdomains or request browser preload.
  return 'max-age=31536000';
}

export function securityHeaders(req, res, next) {
  const hsts = getStrictTransportSecurityHeader({
    nodeEnv: env.nodeEnv,
    requestIsSecure: req.secure,
  });

  if (hsts) {
    res.setHeader('Strict-Transport-Security', hsts);
  }

  return apiSecurityHeaders(req, res, next);
}

export function requireTrustedOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sourceOrigin = requestSourceOrigin(req);

  if (!sourceOrigin || !env.security.allowedOrigins.includes(sourceOrigin)) {
    res.vary('Origin');
    res.vary('Referer');

    return next(
      new ApiError(
        403,
        'REQUEST_ORIGIN_INVALID',
        'The request origin could not be verified.',
      ),
    );
  }

  return next();
}
