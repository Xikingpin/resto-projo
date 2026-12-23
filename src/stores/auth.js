import { reactive } from 'vue';

import {
  getCurrentSession,
  loginUser,
  logoutUser,
} from '../services/api.js';

const CSRF_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

function isValidAuthenticatedData(user, csrfToken) {
  return (
    user !== null &&
    typeof user === 'object' &&
    typeof user.id === 'string' &&
    user.id.length > 0 &&
    typeof user.name === 'string' &&
    typeof user.email === 'string' &&
    CSRF_TOKEN_PATTERN.test(csrfToken || '')
  );
}

export function createAuthStore({
  getCurrentSession: retrieveSession,
  loginUser: authenticate,
  logoutUser: destroySession,
}) {
  const state = reactive({
    status: 'unknown',
    user: null,
    csrfToken: null,
    error: null,
    isLoggingOut: false,
  });

  let initializationPromise = null;

  function clearAuthentication() {
    state.status = 'unauthenticated';
    state.user = null;
    state.csrfToken = null;
    state.error = null;
  }

  // Clear local authentication after the backend rejects the session.
  function invalidateSession() {
    clearAuthentication();
  }

  function setAuthenticated(user, csrfToken) {
    if (!isValidAuthenticatedData(user, csrfToken)) {
      throw new Error('The authentication response is incomplete or invalid.');
    }

    state.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      ...(user.created_at ? { created_at: user.created_at } : {}),
    };

    state.csrfToken = csrfToken;
    state.status = 'authenticated';
    state.error = null;
  }

  async function initialize() {
    if (
      state.status === 'authenticated' ||
      state.status === 'unauthenticated'
    ) {
      return state.status;
    }

    // Share one in-flight initialization across concurrent callers.
    if (initializationPromise) {
      return initializationPromise;
    }

    state.status = 'loading';
    state.error = null;

    const currentPromise = (async () => {
      try {
        const result = await retrieveSession();

        setAuthenticated(
          result?.data?.user,
          result?.data?.csrf_token,
        );

        return state.status;
      } catch (error) {
        // An explicit unauthenticated response means that the
        // server has rejected or expired the session.
        if (
          error?.status === 401 ||
          error?.code === 'UNAUTHENTICATED'
        ) {
          clearAuthentication();
          return state.status;
        }

        // Network and server failures are not proof that the
        // browser session is invalid. Keep the distinction explicit.
        state.status = 'error';
        state.user = null;
        state.csrfToken = null;
        state.error =
          'We could not verify your session. Check your connection and try again.';

        return state.status;
      }
    })();

    initializationPromise = currentPromise;

    try {
      return await currentPromise;
    } finally {
      if (initializationPromise === currentPromise) {
        initializationPromise = null;
      }
    }
  }

  async function login(credentials) {
    const result = await authenticate(credentials);

    setAuthenticated(
      result?.data?.user,
      result?.data?.csrf_token,
    );

    return state.user;
  }

  async function logout() {
    if (
      state.status !== 'authenticated' ||
      !state.user ||
      !state.csrfToken
    ) {
      throw new Error('There is no verified session to sign out.');
    }

    state.isLoggingOut = true;
    state.error = null;

    const csrfToken = state.csrfToken;

    try {
      const result = await destroySession({ csrfToken });

      if (result?.data?.status !== 'logged_out') {
        throw new Error('The server did not confirm logout.');
      }

      clearAuthentication();

      return true;
    } catch (error) {
      // A server-confirmed expired session is already unauthenticated.
      if (
        error?.status === 401 ||
        error?.code === 'UNAUTHENTICATED'
      ) {
        clearAuthentication();
        return true;
      }

      // For network, server or CSRF failures, retain local state:
      // clearing it without confirmed server invalidation would
      // falsely claim that the persistent session was destroyed.
      state.error =
        'We could not complete sign out. Your session may still be active. Please try again.';

      throw error;
    } finally {
      state.isLoggingOut = false;
    }
  }

  return {
    state,

    get isAuthenticated() {
      return (
        state.status === 'authenticated' &&
        state.user !== null
      );
    },

    invalidateSession,
    initialize,
    login,
    logout,
  };
}

export const authStore = createAuthStore({
  getCurrentSession,
  loginUser,
  logoutUser,
});
