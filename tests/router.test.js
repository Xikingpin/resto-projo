import { describe, expect, it } from 'vitest';

import router from '../src/router/index.js';

describe('application routes', () => {
  it('registers the login page at /login', () => {
    const route = router.resolve('/login');

    expect(route.name).toBe('login');
    expect(route.path).toBe('/login');
  });

  it('preserves the registration page at /signup', () => {
    const route = router.resolve('/signup');

    expect(route.name).toBe('signup');
    expect(route.path).toBe('/signup');
  });

  it('preserves existing dashboard navigation', () => {
    const route = router.resolve('/dashboard');

    expect(route.name).toBe('dashboard');
  });
});