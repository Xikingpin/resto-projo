import assert from 'node:assert/strict';
import test from 'node:test';

import app from '../src/app.js';
import pool from '../src/database/pool.js';

async function withServer(callback) {
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  try {
    const address = server.address();

    assert.equal(typeof address, 'object');
    assert.ok(address.port > 0);

    return await callback('http://127.0.0.1:' + address.port);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

test('Express application applies baseline HTTP security headers', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl + '/health/live');

    assert.equal(response.status, 200);

    const contentSecurityPolicy =
      response.headers.get('content-security-policy');

    assert.ok(contentSecurityPolicy);
    assert.ok(contentSecurityPolicy.includes("default-src 'none'"));
    assert.ok(contentSecurityPolicy.includes("frame-ancestors 'none'"));
    assert.ok(contentSecurityPolicy.includes("object-src 'none'"));

    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('x-powered-by'), null);

    // The test environment must not emit production HSTS.
    assert.equal(response.headers.get('strict-transport-security'), null);
  });
});

test('Express application rejects unsafe API requests without a source origin', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl + '/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: '{}',
    });

    assert.equal(response.status, 403);

    const payload = await response.json();

    assert.equal(payload.error.code, 'REQUEST_ORIGIN_INVALID');
  });
});

test('Express application permits a configured origin to reach route authentication', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl + '/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:5173',
        'content-type': 'application/json',
      },
      body: '{}',
    });

    // No authenticated session exists, so route authentication should
    // reject the request. Reaching this response proves the Origin check
    // accepted the configured test frontend origin.
    assert.equal(response.status, 401);
  });
});
test('Express application assigns server-generated request IDs before route and origin handling', async () => {
  await withServer(async (baseUrl) => {
    const callerSuppliedId = 'client-controlled-request-id';

    const successfulResponse = await fetch(baseUrl + '/health/live', {
      headers: {
        'x-request-id': callerSuppliedId,
      },
    });

    assert.equal(successfulResponse.status, 200);

    const successfulRequestId =
      successfulResponse.headers.get('x-request-id');

    assert.ok(successfulRequestId);
    assert.match(
      successfulRequestId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    assert.notEqual(successfulRequestId, callerSuppliedId);

    const rejectedResponse = await fetch(
      baseUrl + '/api/v1/auth/logout',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-request-id': callerSuppliedId,
        },
        body: '{}',
      },
    );

    assert.equal(rejectedResponse.status, 403);

    const rejectedRequestId =
      rejectedResponse.headers.get('x-request-id');

    assert.ok(rejectedRequestId);
    assert.match(
      rejectedRequestId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    assert.notEqual(rejectedRequestId, callerSuppliedId);
    assert.notEqual(rejectedRequestId, successfulRequestId);

    const payload = await rejectedResponse.json();

    assert.equal(payload.error.code, 'REQUEST_ORIGIN_INVALID');
  });
});
test('Express application returns a JSON 404 for an unknown route', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(
      baseUrl + '/api/v1/route-that-does-not-exist',
    );

    assert.equal(response.status, 404);

    assert.deepEqual(await response.json(), {
      error: {
        code: 'NOT_FOUND',
        message: 'The requested resource was not found.',
      },
    });

    const requestId = response.headers.get('x-request-id');

    assert.ok(requestId);
    assert.match(
      requestId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});

test('Express application maps malformed JSON through centralized error handling', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(
      baseUrl + '/api/v1/auth/register',
      {
        method: 'POST',
        headers: {
          origin: 'http://127.0.0.1:5173',
          'content-type': 'application/json',
        },
        body: '{"invalid":',
      },
    );

    assert.equal(response.status, 400);

    assert.deepEqual(await response.json(), {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body contains invalid JSON.',
      },
    });

    const requestId = response.headers.get('x-request-id');

    assert.ok(requestId);
    assert.match(
      requestId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
test('database readiness failures use the centralized safe 503 contract', async () => {
  const originalQuery = pool.query;

  const databaseFailure = new Error('private health database marker');
  databaseFailure.code = '08006';
  databaseFailure.detail = 'private health database detail marker';

  pool.query = async () => {
    throw databaseFailure;
  };

  try {
    await withServer(async (baseUrl) => {
      const response = await fetch(
        baseUrl + '/health?token=private-health-query-marker',
      );

      assert.equal(response.status, 503);

      const responseText = await response.text();

      assert.deepEqual(JSON.parse(responseText), {
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connection is unavailable.',
        },
      });

      assert.ok(response.headers.get('x-request-id'));

      const sensitiveMarkers = [
        'private health database marker',
        'private health database detail marker',
        'private-health-query-marker',
        '08006',
      ];

      for (const marker of sensitiveMarkers) {
        assert.equal(
          responseText.includes(marker),
          false,
          `Database diagnostic leaked into readiness response: ${marker}`,
        );
      }
    });
  } finally {
    pool.query = originalQuery;
  }
});
