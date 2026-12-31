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

function restaurantMembershipCollectionPath(restaurantId) {
  return `${restaurantResourcePath(restaurantId)}/memberships`;
}

function restaurantMembershipItemPath(restaurantId, membershipId) {
  if (typeof membershipId !== 'string' || !membershipId.trim()) {
    throw new TypeError('A valid membership identifier is required.');
  }

  return `${restaurantMembershipCollectionPath(restaurantId)}/${encodeURIComponent(membershipId)}`;
}

function assertMembershipCsrfToken(csrfToken) {
  if (
    typeof csrfToken !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(csrfToken)
  ) {
    throw new TypeError(
      'A valid CSRF token is required to manage restaurant memberships.',
    );
  }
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

    getRestaurantMemberships(restaurantId) {
      return request(restaurantMembershipCollectionPath(restaurantId));
    },

    getRestaurantMembership(restaurantId, membershipId) {
      return request(
        restaurantMembershipItemPath(restaurantId, membershipId),
      );
    },

    async createRestaurantMembership({
      restaurantId,
      email,
      role,
      csrfToken,
    }) {
      assertMembershipCsrfToken(csrfToken);

      return request(restaurantMembershipCollectionPath(restaurantId), {
        method: 'POST',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        body: {
          email,
          role,
        },
      });
    },

    async updateRestaurantMembershipRole({
      restaurantId,
      membershipId,
      role,
      csrfToken,
    }) {
      assertMembershipCsrfToken(csrfToken);

      return request(
        restaurantMembershipItemPath(restaurantId, membershipId),
        {
          method: 'PATCH',
          headers: {
            'X-CSRF-Token': csrfToken,
          },
          body: {
            role,
          },
        },
      );
    },

    async suspendRestaurantMembership({
      restaurantId,
      membershipId,
      csrfToken,
    }) {
      assertMembershipCsrfToken(csrfToken);

      return request(
        `${restaurantMembershipItemPath(restaurantId, membershipId)}/suspend`,
        {
          method: 'POST',
          headers: {
            'X-CSRF-Token': csrfToken,
          },
          body: {},
        },
      );
    },

    async reactivateRestaurantMembership({
      restaurantId,
      membershipId,
      csrfToken,
    }) {
      assertMembershipCsrfToken(csrfToken);

      return request(
        `${restaurantMembershipItemPath(restaurantId, membershipId)}/reactivate`,
        {
          method: 'POST',
          headers: {
            'X-CSRF-Token': csrfToken,
          },
          body: {},
        },
      );
    },

    async revokeRestaurantMembership({
      restaurantId,
      membershipId,
      csrfToken,
    }) {
      assertMembershipCsrfToken(csrfToken);

      return request(
        restaurantMembershipItemPath(restaurantId, membershipId),
        {
          method: 'DELETE',
          headers: {
            'X-CSRF-Token': csrfToken,
          },
        },
      );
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
export const getRestaurantMemberships = (restaurantId) =>
  api.getRestaurantMemberships(restaurantId);
export const getRestaurantMembership = (restaurantId, membershipId) =>
  api.getRestaurantMembership(restaurantId, membershipId);
export const createRestaurantMembership = (options) =>
  api.createRestaurantMembership(options);
export const updateRestaurantMembershipRole = (options) =>
  api.updateRestaurantMembershipRole(options);
export const suspendRestaurantMembership = (options) =>
  api.suspendRestaurantMembership(options);
export const reactivateRestaurantMembership = (options) =>
  api.reactivateRestaurantMembership(options);
export const revokeRestaurantMembership = (options) =>
  api.revokeRestaurantMembership(options);
