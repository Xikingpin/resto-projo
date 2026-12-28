import assert from 'node:assert/strict';
import express from 'express';
import { test } from 'node:test';

import { requestApp } from './helpers/http.js';
import { errorHandler } from '../src/middleware/error.middleware.js';
import {
  getStrictTransportSecurityHeader,
  requireTrustedOrigin,
  securityHeaders,
} from '../src/middleware/security.middleware.js';

function createSecurityTestApp() {
  const app = express();

  app.use(securityHeaders);
  app.use(requireTrustedOrigin);

  app.get('/read', (req, res) => res.status(200).json({ ok: true }));
  app.post('/mutate', (req, res) => res.status(204).end());
  app.patch('/mutate', (req, res) => res.status(204).end());
  app.delete('/mutate', (req, res) => res.status(204).end());

  app.use(errorHandler);

  return app;
}

async function postMutation(app, headers = {}) {
  return requestApp(app, '/mutate', {
    method: 'POST',
    headers: {
      connection: 'close',
      ...headers,
    },
  });
}

test('API responses include the required baseline security headers', async () => {
  const response = await requestApp(createSecurityTestApp(), '/read');

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('x-powered-by'), null);

  const policy = response.headers.get('content-security-policy');
  assert.ok(policy);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /base-uri 'none'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /form-action 'none'/);
  assert.match(policy, /object-src 'none'/);

  assert.equal(response.headers.get('strict-transport-security'), null);
});

test('safe GET requests do not require Origin or Referer', async () => {
  const response = await requestApp(createSecurityTestApp(), '/read', {
    headers: { origin: null },
  });

  assert.equal(response.status, 200);
});

test('unsafe requests accept an exact configured Origin', async () => {
  const response = await postMutation(createSecurityTestApp(), {
    origin: 'http://127.0.0.1:5173',
  });

  assert.equal(response.status, 204);
});

test('unsafe requests accept a trusted Referer only when Origin is absent', async () => {
  const response = await postMutation(createSecurityTestApp(), {
    origin: null,
    referer: 'http://127.0.0.1:5173/profile?tab=details',
  });

  assert.equal(response.status, 204);
});

test('unsafe requests reject an untrusted Origin even when Referer is trusted', async () => {
  const response = await postMutation(createSecurityTestApp(), {
    origin: 'https://attacker.example',
    referer: 'http://127.0.0.1:5173/profile',
  });

  assert.equal(response.status, 403);
  assert.equal(response.headers.get('vary'), 'Origin, Referer');

  assert.deepEqual(JSON.parse(await response.text()), {
    error: {
      code: 'REQUEST_ORIGIN_INVALID',
      message: 'The request origin could not be verified.',
    },
  });
});

test('unsafe requests reject a missing Origin and Referer', async () => {
  const response = await postMutation(createSecurityTestApp(), {
    origin: null,
  });

  assert.equal(response.status, 403);
});

test('unsafe requests reject the opaque null Origin', async () => {
  const response = await postMutation(createSecurityTestApp(), {
    origin: 'null',
    referer: 'http://127.0.0.1:5173/profile',
  });

  assert.equal(response.status, 403);
});

test('unsafe requests reject malformed and non-canonical Origin values', async () => {
  for (const origin of [
    'not-a-url',
    'http://127.0.0.1:5173/',
    'http://user:password@127.0.0.1:5173',
    'ftp://127.0.0.1:5173',
  ]) {
    const response = await postMutation(createSecurityTestApp(), { origin });
    assert.equal(response.status, 403, `Origin should be rejected: ${origin}`);
  }
});

test('unsafe requests reject untrusted Referer origins and suffix lookalikes', async () => {
  for (const referer of [
    'https://attacker.example/action',
    'http://127.0.0.1:5173.attacker.example/action',
  ]) {
    const response = await postMutation(createSecurityTestApp(), {
      origin: null,
      referer,
    });

    assert.equal(response.status, 403, `Referer should be rejected: ${referer}`);
  }
});

test('HSTS is disabled outside secure production requests', () => {
  assert.equal(
    getStrictTransportSecurityHeader({
      nodeEnv: 'development',
      requestIsSecure: true,
    }),
    null,
  );

  assert.equal(
    getStrictTransportSecurityHeader({
      nodeEnv: 'test',
      requestIsSecure: true,
    }),
    null,
  );

  assert.equal(
    getStrictTransportSecurityHeader({
      nodeEnv: 'production',
      requestIsSecure: false,
    }),
    null,
  );

  assert.equal(
    getStrictTransportSecurityHeader({
      nodeEnv: 'production',
      requestIsSecure: true,
    }),
    'max-age=31536000',
  );
});
