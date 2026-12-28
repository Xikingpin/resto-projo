import { expect, test } from '@playwright/test';

test('frontend security headers protect the document and allow the Vue app to load', async ({
  page,
}) => {
  const cspViolations = [];

  page.on('console', (message) => {
    if (
      message.type() === 'error'
      && /content security policy|refused to .*policy/i.test(message.text())
    ) {
      cspViolations.push(message.text());
    }
  });

  const response = await page.goto('/');

  expect(response).not.toBeNull();
  expect(response.status()).toBe(200);

  const headers = response.headers();
  const csp = headers['content-security-policy'];

  expect(csp).toBeTruthy();
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src-attr 'none'");
  expect(csp).toContain("style-src-elem 'self' 'unsafe-inline'");
  expect(csp).toContain('ws://127.0.0.1:5174');

  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

  // Vite development and E2E servers use HTTP, not production HTTPS.
  expect(headers['strict-transport-security']).toBeUndefined();

  await expect(page.locator('#app')).not.toBeEmpty();

  expect(cspViolations).toEqual([]);
});

test('Playwright API fixture sends the configured frontend Origin', async ({
  request,
}) => {
  // Invalid registration data must reach route validation.
  // A 403 here would mean the APIRequestContext did not send the
  // configured trusted frontend Origin through the Vite proxy.
  const response = await request.post('/api/v1/auth/register', {
    data: {
      name: '',
      email: 'not-an-email',
      password: 'short',
    },
  });

  expect(response.status()).toBe(400);

  const body = await response.json();

  expect(body).toMatchObject({
    error: {
      code: 'VALIDATION_ERROR',
      message: 'The registration details are invalid.',
    },
  });
});
