import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createAuthStore } from '../src/stores/auth.js';

const VALID_CSRF_TOKEN = 'a'.repeat(64);

function successfulSession() {
  return {
    data: {
      user: {
        id: 'user-123',
        name: 'Henry Saya',
        email: 'henry@example.com',
      },
      csrf_token: VALID_CSRF_TOKEN,
    },
  };
}

function createStore() {
  const getCurrentSession = vi.fn();
  const loginUser = vi.fn();
  const logoutUser = vi.fn();

  const store = createAuthStore({
    getCurrentSession,
    loginUser,
    logoutUser,
  });

  return {
    store,
    getCurrentSession,
    loginUser,
    logoutUser,
  };
}

describe('central authentication store', () => {
  it('starts in an explicit unknown state', () => {
    const { store } = createStore();

    expect(store.state.status).toBe('unknown');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it('restores an existing authenticated session', async () => {
    const { store, getCurrentSession } = createStore();

    getCurrentSession.mockResolvedValue(successfulSession());

    const status = await store.initialize();

    expect(status).toBe('authenticated');
    expect(getCurrentSession).toHaveBeenCalledOnce();
    expect(store.isAuthenticated).toBe(true);
    expect(store.state.user).toMatchObject({
      id: 'user-123',
      name: 'Henry Saya',
      email: 'henry@example.com',
    });
    expect(store.state.csrfToken).toBe(VALID_CSRF_TOKEN);
  });

  it('handles an expired or missing session as unauthenticated', async () => {
    const { store, getCurrentSession } = createStore();

    getCurrentSession.mockRejectedValue({
      status: 401,
      code: 'UNAUTHENTICATED',
    });

    const status = await store.initialize();

    expect(status).toBe('unauthenticated');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it('distinguishes session verification failures from invalid sessions', async () => {
    const { store, getCurrentSession } = createStore();

    getCurrentSession.mockRejectedValue({
      code: 'NETWORK_ERROR',
      message: 'Network unavailable.',
    });

    const status = await store.initialize();

    expect(status).toBe('error');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
    expect(store.isAuthenticated).toBe(false);
    expect(store.state.error).toContain('could not verify your session');
  });

  it('shares one initialization request across concurrent callers', async () => {
    let resolveRequest;

    const { store, getCurrentSession } = createStore();

    getCurrentSession.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const first = store.initialize();
    const second = store.initialize();

    expect(store.state.status).toBe('loading');
    expect(getCurrentSession).toHaveBeenCalledOnce();

    resolveRequest(successfulSession());

    const results = await Promise.all([first, second]);

    expect(results).toEqual([
      'authenticated',
      'authenticated',
    ]);
  });

  it('allows retry after a transient session verification failure', async () => {
    const { store, getCurrentSession } = createStore();

    getCurrentSession
      .mockRejectedValueOnce({
        code: 'NETWORK_ERROR',
      })
      .mockResolvedValueOnce(successfulSession());

    expect(await store.initialize()).toBe('error');
    expect(await store.initialize()).toBe('authenticated');
    expect(getCurrentSession).toHaveBeenCalledTimes(2);
  });

  it('establishes shared authentication state after login', async () => {
    const { store, loginUser } = createStore();

    loginUser.mockResolvedValue(successfulSession());

    const user = await store.login({
      email: 'henry@example.com',
      password: 'existing-password',
    });

    expect(loginUser).toHaveBeenCalledWith({
      email: 'henry@example.com',
      password: 'existing-password',
    });

    expect(user.name).toBe('Henry Saya');
    expect(store.isAuthenticated).toBe(true);
    expect(store.state.csrfToken).toBe(VALID_CSRF_TOKEN);
  });

  it('rejects incomplete login or session responses', async () => {
    const { store, loginUser } = createStore();

    loginUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          name: 'Henry Saya',
          email: 'henry@example.com',
        },
      },
    });

    await expect(
      store.login({
        email: 'henry@example.com',
        password: 'password',
      }),
    ).rejects.toThrow('authentication response is incomplete or invalid');

    expect(store.isAuthenticated).toBe(false);
    expect(store.state.csrfToken).toBeNull();
  });

  it('destroys the backend session and clears authentication state on logout', async () => {
    const { store, loginUser, logoutUser } = createStore();

    loginUser.mockResolvedValue(successfulSession());

    await store.login({
      email: 'henry@example.com',
      password: 'password',
    });

    logoutUser.mockResolvedValue({
      data: {
        status: 'logged_out',
      },
    });

    const result = await store.logout();

    expect(result).toBe(true);
    expect(logoutUser).toHaveBeenCalledWith({
      csrfToken: VALID_CSRF_TOKEN,
    });

    expect(store.state.status).toBe('unauthenticated');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
    expect(store.isAuthenticated).toBe(false);
    expect(store.state.isLoggingOut).toBe(false);
  });

  it('clears authentication when the backend confirms the session is already expired during logout', async () => {
    const { store, loginUser, logoutUser } = createStore();

    loginUser.mockResolvedValue(successfulSession());

    await store.login({
      email: 'henry@example.com',
      password: 'password',
    });

    logoutUser.mockRejectedValue({
      status: 401,
      code: 'UNAUTHENTICATED',
    });

    const result = await store.logout();

    expect(result).toBe(true);
    expect(store.state.status).toBe('unauthenticated');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
  });

  it('preserves authenticated state when logout cannot reach the server', async () => {
    const { store, loginUser, logoutUser } = createStore();

    loginUser.mockResolvedValue(successfulSession());

    await store.login({
      email: 'henry@example.com',
      password: 'password',
    });

    logoutUser.mockRejectedValue({
      code: 'NETWORK_ERROR',
      message: 'Network unavailable.',
    });

    await expect(
      store.logout(),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });

    expect(store.isAuthenticated).toBe(true);
    expect(store.state.user.email).toBe('henry@example.com');
    expect(store.state.csrfToken).toBe(VALID_CSRF_TOKEN);
    expect(store.state.error).toContain('could not complete sign out');
    expect(store.state.isLoggingOut).toBe(false);
  });
});

// ==========================================
// ISSUE #15: PROFILE SESSION INVALIDATION
// ==========================================

describe('profile session invalidation', () => {
  it('clears authenticated user and CSRF state when the backend rejects the session', async () => {
    const {
      store,
      loginUser,
      logoutUser,
    } = createStore();

    loginUser.mockResolvedValue(successfulSession());

    await store.login({
      email: 'henry@example.com',
      password: 'existing-password',
    });

    expect(store.isAuthenticated).toBe(true);
    expect(store.state.csrfToken).toBe(VALID_CSRF_TOKEN);

    store.invalidateSession();

    expect(store.state.status).toBe('unauthenticated');
    expect(store.state.user).toBeNull();
    expect(store.state.csrfToken).toBeNull();
    expect(store.state.error).toBeNull();
    expect(store.isAuthenticated).toBe(false);

    // Session invalidation is a local response to an authoritative
    // backend rejection. It must not initiate another logout request.
    expect(logoutUser).not.toHaveBeenCalled();
  });
});
