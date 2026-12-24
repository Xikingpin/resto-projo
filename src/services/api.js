const DEFAULT_API_BASE_URL = '/api/v1';

export class ApiError extends Error {
  constructor(message, { status = null, code = 'API_ERROR' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function resolveApiBaseUrl() {
  const configuredUrl = import.meta.env?.VITE_API_BASE_URL;

  return (configuredUrl || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

function restaurantResourcePath(restaurantId) {
  if (typeof restaurantId !== 'string' || !restaurantId.trim()) {
    throw new TypeError('A valid restaurant identifier is required.');
  }

  return `restaurants/${encodeURIComponent(restaurantId)}`;
}

export function createApiClient({
  baseUrl = resolveApiBaseUrl(),
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    throw new TypeError('A valid API base URL is required.');
  }

  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');

  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A fetch implementation is required.');
  }

  async function request(path, options = {}) {
    const {
      method = 'GET',
      body,
      headers = {},
    } = options;

    const normalizedPath = path.replace(/^\/+/, '');

    const requestHeaders = {
      Accept: 'application/json',
      ...headers,
    };

    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json';
    }

    let response;
    let responseBody = null;

    try {
      response = await fetchImpl(
        `${normalizedBaseUrl}/${normalizedPath}`,
        {
          method,
          headers: requestHeaders,
          credentials: 'include',
          ...(body !== undefined
            ? { body: JSON.stringify(body) }
            : {}),
        },
      );

      const responseText = await response.text();

      if (responseText) {
        try {
          responseBody = JSON.parse(responseText);
        } catch {
          if (response.ok) {
            throw new ApiError(
              'The server returned an invalid response.',
              {
                status: response.status,
                code: 'INVALID_RESPONSE',
              },
            );
          }
        }
      }
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      throw new ApiError(
        'Unable to reach the server. Check your connection and try again.',
        { code: 'NETWORK_ERROR' },
      );
    }

    if (!response.ok) {
      const serverError = responseBody?.error;

      throw new ApiError(
        typeof serverError?.message === 'string'
          ? serverError.message
          : 'The server could not complete your request.',
        {
          status: response.status,
          code: serverError?.code || 'HTTP_ERROR',
        },
      );
    }

    return responseBody;
  }

  return Object.freeze({
    request,

    registerUser({ name, email, password }) {
      return request('auth/register', {
        method: 'POST',
        body: {
          name,
          email,
          password,
        },
      });
    },

    loginUser({ email, password }) {
      return request('auth/login', {
        method: 'POST',
        body: {
          email,
          password,
        },
      });
    },

    getCurrentUserProfile() {
      return request('users/me');
    },

    getRestaurants() {
      return request('restaurants');
    },

    async createRestaurant({ name, csrfToken }) {
      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(csrfToken)
      ) {
        throw new TypeError('A valid CSRF token is required to create a restaurant.');
      }

      return request('restaurants', {
        method: 'POST',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        body: {
          name,
        },
      });
    },

    getRestaurant(restaurantId) {
      return request(restaurantResourcePath(restaurantId));
    },

    async updateRestaurant({ restaurantId, name, csrfToken }) {
      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(csrfToken)
      ) {
        throw new TypeError('A valid CSRF token is required to update a restaurant.');
      }

      return request(restaurantResourcePath(restaurantId), {
        method: 'PATCH',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        body: {
          name,
        },
      });
    },

    async archiveRestaurant({ restaurantId, csrfToken }) {
      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(csrfToken)
      ) {
        throw new TypeError('A valid CSRF token is required to archive a restaurant.');
      }

      return request(restaurantResourcePath(restaurantId), {
        method: 'DELETE',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      });
    },

    getCurrentSession() {
      return request('auth/session');
    },

    async logoutUser({ csrfToken }) {
      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(csrfToken)
      ) {
        throw new TypeError('A valid CSRF token is required for logout.');
      }

      return request('auth/logout', {
        method: 'POST',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        body: {},
      });
    },
  });
}

export const api = createApiClient();
export const registerUser = (user) => api.registerUser(user);
export const loginUser = (credentials) => api.loginUser(credentials);
export const getCurrentUserProfile = () => api.getCurrentUserProfile();
export const getRestaurants = () => api.getRestaurants();
export const createRestaurant = (restaurant) => api.createRestaurant(restaurant);
export const getRestaurant = (restaurantId) => api.getRestaurant(restaurantId);
export const updateRestaurant = (options) => api.updateRestaurant(options);
export const archiveRestaurant = (options) => api.archiveRestaurant(options);
export const getCurrentSession = () => api.getCurrentSession();
export const logoutUser = (options) => api.logoutUser(options);
