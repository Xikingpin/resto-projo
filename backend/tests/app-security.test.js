import assert from 'node:assert/strict';
import test from 'node:test';

import app from '../src/app.js';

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
