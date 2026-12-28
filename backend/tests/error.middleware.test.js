import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import express from 'express';
import { test } from 'node:test';

import { ApiError } from '../src/errors/api-error.js';
import { createLogger } from '../src/logging/logger.js';
import { RestaurantServiceError } from '../src/modules/restaurants/restaurants.service.js';
import {
  AuthenticationError,
  RegistrationError,
} from '../src/modules/auth/auth.service.js';
import {
  createErrorHandler,
  errorHandler,
  notFoundHandler,
} from '../src/middleware/error.middleware.js';

import { requestApp } from './helpers/http.js';

function createLogCapture() {
  let output = '';

  const destination = new Writable({
    write(chunk, encoding, callback) {
      output += chunk.toString('utf8');
      callback();
    },
  });

  return {
    logger: createLogger({
      level: 'trace',
      destination,
    }),

    get output() {
      return output;
    },
  };
}

async function flushLogOutput() {
  await new Promise((resolve) => setImmediate(resolve));
}
function createErrorTestApp(errorMiddleware = errorHandler) {
  const app = express();

  app.use((req, res, next) => {
    req.id = 'error-test-request-id';
    next();
  });

  app.use(express.json({ limit: '16b' }));

  app.get('/api-error', (req, res, next) => {
    return next(
      new ApiError(
        409,
        'RESOURCE_CONFLICT',
        'The requested operation conflicts with existing data.',
      ),
    );
  });

  app.get('/registration-error', (req, res, next) => {
    return next(
      new RegistrationError(
        'EMAIL_ALREADY_EXISTS',
        'An account with this email address already exists.',
      ),
    );
  });

  app.get('/authentication-error', (req, res, next) => {
    return next(new AuthenticationError());
  });

  app.get('/restaurant-not-found-error', (req, res, next) => {
    return next(
      new RestaurantServiceError(
        404,
        'RESTAURANT_NOT_FOUND',
        'The requested restaurant was not found.',
      ),
    );
  });

  app.get('/restaurant-reference-conflict-error', (req, res, next) => {
    return next(
      new RestaurantServiceError(
        409,
        'RESTAURANT_REFERENCE_CONFLICT',
        'The restaurant operation conflicts with an existing relationship.',
      ),
    );
  });

  app.get('/restaurant-invalid-data-error', (req, res, next) => {
    return next(
      new RestaurantServiceError(
        400,
        'INVALID_RESTAURANT_DATA',
        'The supplied restaurant data is invalid.',
      ),
    );
  });

  app.get('/database-unavailable', (req, res, next) => {
    const cause = new Error('private database connection marker');
    cause.code = '08006';
    cause.detail = 'private database detail marker';
    cause.stack = 'private database stack marker';

    return next(
      new ApiError(
        503,
        'DATABASE_UNAVAILABLE',
        'Database connection is unavailable.',
        { cause },
      ),
    );
  });
  app.get('/unexpected-error', (req, res, next) => {
    const error = new Error('private database connection marker');
    error.code = '08006';
    error.detail = 'private database detail marker';

    return next(error);
  });

  app.post('/body', (req, res) => {
    return res.status(200).json({ data: req.body });
  });

  app.use(notFoundHandler);
  app.use(errorMiddleware);

  return app;
}

test('ApiError accepts valid HTTP error status, code and public message', () => {
  const error = new ApiError(
    409,
    'RESOURCE_CONFLICT',
    'The resource conflicts with an existing record.',
  );

  assert.equal(error.name, 'ApiError');
  assert.equal(error.status, 409);
  assert.equal(error.code, 'RESOURCE_CONFLICT');
  assert.equal(
    error.publicMessage,
    'The resource conflicts with an existing record.',
  );
  assert.equal(error.isOperational, true);
});

test('ApiError can retain an internal cause without exposing it as its public message', () => {
  const cause = new Error('private database diagnostic marker');

  const error = new ApiError(
    503,
    'DATABASE_UNAVAILABLE',
    'Database connection is unavailable.',
    { cause },
  );

  assert.equal(error.cause, cause);
  assert.equal(error.message, 'Database connection is unavailable.');
  assert.equal(error.publicMessage, 'Database connection is unavailable.');
});

test('ApiError rejects invalid HTTP statuses', () => {
  for (const status of [200, 301, 399, 600, '500', NaN]) {
    assert.throws(
      () => new ApiError(status, 'INVALID_STATUS', 'Safe message.'),
      TypeError,
    );
  }
});

test('ApiError rejects invalid error codes', () => {
  for (const code of ['', 'lowercase', 'INVALID CODE', '1INVALID', 'A'.repeat(65)]) {
    assert.throws(
      () => new ApiError(400, code, 'Safe message.'),
      TypeError,
    );
  }
});

test('ApiError rejects empty public messages', () => {
  for (const message of ['', '   ', null, 123]) {
    assert.throws(
      () => new ApiError(400, 'INVALID_REQUEST', message),
      TypeError,
    );
  }
});

test('central error middleware preserves an ApiError public contract', async () => {
  const response = await requestApp(createErrorTestApp(), '/api-error');

  assert.equal(response.status, 409);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'RESOURCE_CONFLICT',
      message: 'The requested operation conflicts with existing data.',
    },
  });
});

test('central error middleware maps malformed JSON to the existing validation contract', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/body',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: '{"invalid":',
    },
  );

  assert.equal(response.status, 400);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'The request body contains invalid JSON.',
    },
  });
});

test('central error middleware maps oversized JSON bodies to 413', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/body',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: '{"payload":"this body is larger than sixteen bytes"}',
    },
  );

  assert.equal(response.status, 413);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The request body exceeds the allowed size.',
    },
  });
});

test('unmatched routes return a consistent JSON 404 response', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/api/v1/route-that-does-not-exist',
  );

  assert.equal(response.status, 404);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
    },
  });
});

test('central middleware maps typed registration errors without changing the public contract', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/registration-error',
  );

  assert.equal(response.status, 409);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'EMAIL_ALREADY_EXISTS',
      message: 'An account with this email address already exists.',
    },
  });
});

test('central middleware maps typed authentication errors without changing the public contract', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/authentication-error',
  );

  assert.equal(response.status, 401);

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    },
  });
});

test('central middleware preserves restaurant not-found, conflict and validation contracts', async () => {
  const cases = [
    {
      path: '/restaurant-not-found-error',
      status: 404,
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    },
    {
      path: '/restaurant-reference-conflict-error',
      status: 409,
      code: 'RESTAURANT_REFERENCE_CONFLICT',
      message: 'The restaurant operation conflicts with an existing relationship.',
    },
    {
      path: '/restaurant-invalid-data-error',
      status: 400,
      code: 'INVALID_RESTAURANT_DATA',
      message: 'The supplied restaurant data is invalid.',
    },
  ];

  for (const expected of cases) {
    const response = await requestApp(
      createErrorTestApp(),
      expected.path,
    );

    assert.equal(response.status, expected.status);

    assert.deepEqual(JSON.parse(await response.text()), {
      error: {
        code: expected.code,
        message: expected.message,
      },
    });
  }
});

test('unexpected errors never expose their message or database diagnostics', async () => {
  const response = await requestApp(
    createErrorTestApp(),
    '/unexpected-error',
  );

  assert.equal(response.status, 500);

  const responseText = await response.text();
  const payload = JSON.parse(responseText);

  assert.deepEqual(payload, {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });

  assert.equal(responseText.includes('private database connection marker'), false);
  assert.equal(responseText.includes('private database detail marker'), false);
  assert.equal(responseText.includes('08006'), false);
  assert.equal(responseText.includes('stack'), false);
});

test('error middleware delegates when response headers have already been sent', () => {
  const error = new Error('late response failure');
  let delegatedError;

  const response = {
    headersSent: true,
  };

  errorHandler(error, {}, response, (receivedError) => {
    delegatedError = receivedError;
  });

  assert.equal(delegatedError, error);
});
test('central error handler logs only safe metadata for database failures', async () => {
  const capture = createLogCapture();

  const response = await requestApp(
    createErrorTestApp(createErrorHandler(capture.logger)),
    '/database-unavailable?token=private-query-marker',
  );

  assert.equal(response.status, 503);

  const responseText = await response.text();

  assert.deepEqual(JSON.parse(responseText), {
    error: {
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database connection is unavailable.',
    },
  });

  await flushLogOutput();

  const records = capture.output
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  assert.equal(records.length, 1);

  const record = records[0];

  assert.equal(record.level, 50);
  assert.equal(record.event, 'http.request.failed');
  assert.equal(record.requestId, 'error-test-request-id');
  assert.equal(record.method, 'GET');
  assert.equal(record.route, '/database-unavailable');
  assert.equal(record.statusCode, 503);
  assert.equal(record.apiErrorCode, 'DATABASE_UNAVAILABLE');
  assert.equal(record.databaseErrorCode, '08006');

  const sensitiveMarkers = [
    'private database connection marker',
    'private database detail marker',
    'private database stack marker',
    'private-query-marker',
  ];

  for (const marker of sensitiveMarkers) {
    assert.equal(
      capture.output.includes(marker),
      false,
      `Sensitive information leaked into logs: ${marker}`,
    );

    assert.equal(
      responseText.includes(marker),
      false,
      `Sensitive information leaked into the API response: ${marker}`,
    );
  }

  assert.equal(Object.hasOwn(record, 'stack'), false);
  assert.equal(Object.hasOwn(record, 'err'), false);
  assert.equal(Object.hasOwn(record, 'error'), false);
});

test('central error handler does not log expected client errors', async () => {
  const capture = createLogCapture();

  const response = await requestApp(
    createErrorTestApp(createErrorHandler(capture.logger)),
    '/api-error',
  );

  assert.equal(response.status, 409);

  await flushLogOutput();

  assert.equal(capture.output, '');
});
