import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const authMock = vi.hoisted(() => ({
  state: {
    status: 'unknown',
    user: null,
  },

  initialize: vi.fn(),

  get isAuthenticated() {
    return (
      this.state.status === 'authenticated' &&
      this.state.user !== null
    );
  },
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: authMock,
}));

import router from '../src/router/index.js';

describe('application routes and authentication guards', () => {
  beforeEach(async () => {
    vi.clearAllMocks();

    authMock.state.status = 'unauthenticated';
    authMock.state.user = null;

    authMock.initialize.mockResolvedValue('unauthenticated');

    // Start each navigation test from a known unprotected route.
    await router.replace('/test-reset-route');
  });

  it('registers the login route as guest-only', () => {
    const route = router.resolve('/login');

    expect(route.name).toBe('login');
    expect(route.meta.guestOnly).toBe(true);
    expect(route.meta.requiresAuth).toBeFalsy();
  });

  it('registers the signup route as guest-only', () => {
    const route = router.resolve('/signup');

    expect(route.name).toBe('signup');
    expect(route.meta.guestOnly).toBe(true);
  });

  it('marks dashboard as a protected route', () => {
    const route = router.resolve('/dashboard');

    expect(route.name).toBe('dashboard');
    expect(route.meta.requiresAuth).toBe(true);
  });

  it('marks profile as a protected route', () => {
    const route = router.resolve('/profile');

    expect(route.name).toBe('profile');
    expect(route.meta.requiresAuth).toBe(true);
  });

  it('marks restaurants as a protected route', () => {
    const route = router.resolve('/restaurants');

    expect(route.name).toBe('restaurants');
    expect(route.meta.requiresAuth).toBe(true);
  });

  it('redirects unauthenticated users from restaurants and preserves their destination', async () => {
    const destination = '/restaurants?filter=active';

    authMock.state.status = 'unknown';
    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'unauthenticated';
      authMock.state.user = null;
      return 'unauthenticated';
    });

    await router.push(destination);

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe(destination);
    expect(authMock.initialize).toHaveBeenCalledOnce();
  });
  it('registers restaurant details as a protected route with its restaurant ID', () => {
    const route = router.resolve('/restaurants/restaurant-123');

    expect(route.name).toBe('restaurant-details');
    expect(route.params.id).toBe('restaurant-123');
    expect(route.meta.requiresAuth).toBe(true);
  });

  it('redirects unauthenticated users from restaurant details and preserves their destination', async () => {
    const destination = '/restaurants/restaurant-123?tab=details';

    authMock.state.status = 'unknown';
    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'unauthenticated';
      authMock.state.user = null;
      return 'unauthenticated';
    });

    await router.push(destination);

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe(destination);
    expect(authMock.initialize).toHaveBeenCalledOnce();
  });
  it('redirects unauthenticated users to login and preserves their destination', async () => {
    const destination = '/profile?filter=active';

    authMock.state.status = 'unknown';
    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'unauthenticated';
      authMock.state.user = null;
      return 'unauthenticated';
    });

    await router.push(destination);

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe(destination);
    expect(authMock.initialize).toHaveBeenCalledOnce();
  });

  it('allows authenticated users to access protected routes', async () => {
    authMock.state.status = 'authenticated';
    authMock.state.user = {
      id: 'user-123',
      name: 'Henry Saya',
      email: 'henry@example.com',
    };

    await router.push('/profile');

    expect(router.currentRoute.value.name).toBe('profile');
    expect(authMock.initialize).not.toHaveBeenCalled();
  });

  it('redirects authenticated users from legacy users URLs to profile and preserves query and hash', async () => {
    authMock.state.status = 'authenticated';
    authMock.state.user = {
      id: 'user-123',
      name: 'Test User',
      email: 'test@example.com',
    };

    await router.push('/users?filter=active#details');

    expect(router.currentRoute.value.name).toBe('profile');
    expect(router.currentRoute.value.fullPath).toBe('/profile?filter=active#details');
    expect(authMock.initialize).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated legacy users URLs to login using the canonical profile destination', async () => {
    authMock.state.status = 'unknown';
    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'unauthenticated';
      authMock.state.user = null;
      return 'unauthenticated';
    });

    await router.push('/users?filter=active');

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/profile?filter=active');
    expect(authMock.initialize).toHaveBeenCalledOnce();
  });
  it('redirects authenticated users away from guest-only pages', async () => {
    authMock.state.status = 'authenticated';
    authMock.state.user = {
      id: 'user-123',
      name: 'Henry Saya',
      email: 'henry@example.com',
    };

    await router.push('/login');

    expect(router.currentRoute.value.name).toBe('dashboard');
  });

  it('waits for session initialization before completing protected navigation', async () => {
    let finishInitialization;
    let signalResolverReady;

    const resolverReady = new Promise((resolve) => {
      signalResolverReady = resolve;
    });

    authMock.state.status = 'unknown';

    authMock.initialize.mockImplementation(() => (
      new Promise((resolve) => {
        finishInitialization = resolve;
        signalResolverReady();
      })
    ));

    const navigation = router.push('/dashboard');

    // Wait until the guard has actually started session initialization.
    await resolverReady;

    expect(router.currentRoute.value.name).toBe('not-found');

    // Session is confirmed unauthenticated.
    authMock.state.status = 'unauthenticated';
    authMock.state.user = null;

    finishInitialization('unauthenticated');

    await navigation;

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/dashboard');
  });

  it('fails closed when session verification cannot reach the server', async () => {
    authMock.state.status = 'unknown';

    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'error';
      return 'error';
    });

    await router.push('/profile');

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/profile');
    expect(router.currentRoute.value.query.sessionError).toBe('1');
  });

  it('allows guest pages to remain accessible when session verification fails', async () => {
    authMock.state.status = 'unknown';

    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'error';
      return 'error';
    });

    await router.push('/login');

    expect(router.currentRoute.value.name).toBe('login');
  });

  it('registers restaurant staff management as a protected restaurant-scoped route', () => {
    const route = router.resolve('/restaurants/restaurant-123/staff');

    expect(route.name).toBe('restaurant-staff');
    expect(route.params.id).toBe('restaurant-123');
    expect(route.meta.requiresAuth).toBe(true);
  });

  it('redirects unauthenticated users from staff management and preserves the destination', async () => {
    const destination = '/restaurants/restaurant-123/staff';

    authMock.state.status = 'unknown';
    authMock.initialize.mockImplementation(async () => {
      authMock.state.status = 'unauthenticated';
      authMock.state.user = null;
      return 'unauthenticated';
    });

    await router.push(destination);

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe(destination);
    expect(authMock.initialize).toHaveBeenCalledOnce();
  });
  it('does not require authentication merely to view the not-found page', async () => {
    await router.push('/some-unknown-page');

    expect(router.currentRoute.value.name).toBe('not-found');
  });

  it('does not initialize the session repeatedly after a state is established', async () => {
    authMock.state.status = 'unauthenticated';

    await router.push('/signup');
    await router.push('/login');

    expect(authMock.initialize).not.toHaveBeenCalled();
  });
});
