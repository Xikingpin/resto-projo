import { ApiError } from '../errors/api-error.js';
import { logger } from '../logging/logger.js';

const INTERNAL_SERVER_ERROR = Object.freeze({
  status: 500,
  code: 'INTERNAL_SERVER_ERROR',
  message: 'An unexpected server error occurred.',
});

function classifyError(error) {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      code: error.code,
      message: error.publicMessage,
    };
  }

  if (error?.type === 'entity.too.large') {
    return {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The request body exceeds the allowed size.',
    };
  }

  if (error?.type === 'entity.parse.failed') {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'The request body contains invalid JSON.',
    };
  }

  return INTERNAL_SERVER_ERROR;
}

function getDatabaseErrorCode(error) {
  const candidates = [
    error?.code,
    error?.cause?.code,
  ];

  return candidates.find((candidate) => (
    typeof candidate === 'string' &&
    /^[0-9A-Z]{5}$/.test(candidate)
  ));
}

function getRouteTemplate(req) {
  const routePath = typeof req.route?.path === 'string'
    ? req.route.path
    : 'unmatched';

  const baseUrl = typeof req.baseUrl === 'string'
    ? req.baseUrl
    : '';

  return `${baseUrl}${routePath}`;
}

function logServerFailure(log, error, req, publicError) {
  const metadata = {
    event: 'http.request.failed',
    method: typeof req.method === 'string'
      ? req.method
      : 'UNKNOWN',
    route: getRouteTemplate(req),
    statusCode: publicError.status,
    apiErrorCode: publicError.code,
  };

  if (typeof req.id === 'string') {
    metadata.requestId = req.id;
  }

  const databaseErrorCode = getDatabaseErrorCode(error);

  if (databaseErrorCode) {
    metadata.databaseErrorCode = databaseErrorCode;
  }

  // Deliberately exclude raw errors, messages, stacks, request URLs,
  // query strings, headers, bodies, sessions and database diagnostics.
  log.error(metadata, 'HTTP request failed');
}

export function notFoundHandler(req, res, next) {
  return next(
    new ApiError(
      404,
      'NOT_FOUND',
      'The requested resource was not found.',
    ),
  );
}

export function createErrorHandler(log = logger) {
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) {
      return next(error);
    }

    const publicError = classifyError(error);

    // Client errors are expected and are not logged as server failures.
    if (publicError.status >= 500) {
      logServerFailure(log, error, req, publicError);
    }

    return res.status(publicError.status).json({
      error: {
        code: publicError.code,
        message: publicError.message,
      },
    });
  };
}

export const errorHandler = createErrorHandler();
