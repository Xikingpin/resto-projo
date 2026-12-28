import assert from 'node:assert/strict';
import express from 'express';
import { test } from 'node:test';

import { requestApp } from './helpers/http.js';
import { errorHandler } from '../src/middleware/error.middleware.js';
import { requestId } from '../src/middleware/request-id.middleware.js';
import { requireTrustedOrigin } from '../src/middleware/security.middleware.js';

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createRequestIdTestApp({ enforceTrustedOrigin = false } = {}) {
  const app = express();

  // Request correlation must run before origin/security rejection.
  app.use(requestId);

  if (enforceTrustedOrigin) {
    app.use(requireTrustedOrigin);
  }

  app.get('/request-id', (req, res) => {
    return res.status(200).json({
      requestId: req.id,
    });
  });

  app.post('/mutate', (req, res) => {
    return res.status(204).end();
  });

  // Match the production API error-response pipeline.
  app.use(errorHandler);

  return app;
}

test('request-ID middleware assigns a UUIDv4 to the request and response header', async () => {
  const response = await requestApp(
    createRequestIdTestApp(),
    '/request-id',
  );

  assert.equal(response.status, 200);

  const requestIdHeader = response.headers.get('x-request-id');

  assert.ok(requestIdHeader);
  assert.match(requestIdHeader, UUID_V4_PATTERN);

  const body = JSON.parse(await response.text());

  assert.equal(body.requestId, requestIdHeader);
});

test('request-ID middleware ignores a caller-supplied X-Request-Id', async () => {
  const callerSuppliedId = 'attacker-controlled-request-id';

  const response = await requestApp(
    createRequestIdTestApp(),
    '/request-id',
    {
      headers: {
        'x-request-id': callerSuppliedId,
      },
    },
  );

  assert.equal(response.status, 200);

  const requestIdHeader = response.headers.get('x-request-id');

  assert.ok(requestIdHeader);
  assert.match(requestIdHeader, UUID_V4_PATTERN);
  assert.notEqual(requestIdHeader, callerSuppliedId);

  const body = JSON.parse(await response.text());

  assert.equal(body.requestId, requestIdHeader);
  assert.notEqual(body.requestId, callerSuppliedId);
});

test('request-ID middleware generates a distinct ID for every request', async () => {
  const app = createRequestIdTestApp();

  const firstResponse = await requestApp(app, '/request-id');
  const secondResponse = await requestApp(app, '/request-id');

  assert.equal(firstResponse.status, 200);
  assert.equal(secondResponse.status, 200);

  const firstId = firstResponse.headers.get('x-request-id');
  const secondId = secondResponse.headers.get('x-request-id');

  assert.match(firstId, UUID_V4_PATTERN);
  assert.match(secondId, UUID_V4_PATTERN);
  assert.notEqual(firstId, secondId);
});

test('request-ID is included when trusted-origin middleware rejects a request', async () => {
  const response = await requestApp(
    createRequestIdTestApp({ enforceTrustedOrigin: true }),
    '/mutate',
    {
      method: 'POST',
      headers: {
        origin: 'https://attacker.example',
      },
    },
  );

  assert.equal(response.status, 403);

  const requestIdHeader = response.headers.get('x-request-id');

  assert.ok(requestIdHeader);
  assert.match(requestIdHeader, UUID_V4_PATTERN);

  const body = JSON.parse(await response.text());

  assert.equal(body.error.code, 'REQUEST_ORIGIN_INVALID');
});
