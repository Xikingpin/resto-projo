import { describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  createApiClient,
} from '../src/services/api.js';

function createResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: vi.fn().mockResolvedValue(JSON.stringify(body)),
  };
}

describe('frontend API client', () => {
  it('sends registration to the configured backend endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          id: 'generated-user-id',
          name: 'Henry Saya',
          email: 'henry@example.com',
          created_at: '2026-12-22T12:00:00.000Z',
        },
      }, 201),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const user = {
      name: 'Henry Saya',
      email: 'henry@example.com',
      password: 'a-long-passphrase-with-enough-length',
    };

    const result = await client.registerUser(user);

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/auth/register');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });

    expect(JSON.parse(options.body)).toEqual(user);
    expect(result.data.email).toBe('henry@example.com');
  });

  it('never sends password confirmation or extra fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({ data: { id: 'generated-user-id' } }, 201),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await client.registerUser({
      name: 'Test User',
      email: 'test@example.com',
      password: 'correct-password-value',
      confirmPassword: 'correct-password-value',
      rememberMe: true,
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);

    expect(Object.keys(body).sort()).toEqual([
      'email',
      'name',
      'password',
    ]);

    expect(body).not.toHaveProperty('confirmPassword');
    expect(body).not.toHaveProperty('rememberMe');
  });

  it('converts backend validation errors into ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'The registration details are invalid.',
        },
      }, 400),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.registerUser({})).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('handles duplicate email responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email address already exists.',
        },
      }, 409),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.registerUser({})).rejects.toMatchObject({
      status: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
  });

  it('handles oversized registration responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'The request body exceeds the allowed size.',
        },
      }, 413),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.registerUser({})).rejects.toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });

  it('handles unexpected backend failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected server error occurred.',
        },
      }, 500),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.registerUser({})).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  it('handles network failures without exposing internal exceptions', async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError('sensitive connection details'),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    let caughtError;

    try {
      await client.registerUser({});
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(ApiError);
    expect(caughtError.code).toBe('NETWORK_ERROR');
    expect(caughtError.status).toBeNull();
    expect(caughtError.message).toContain('Unable to reach the server');
    expect(caughtError.message).not.toContain('sensitive connection details');
  });

  it('rejects successful responses containing invalid JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: vi.fn().mockResolvedValue('not-json'),
    });

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.registerUser({})).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 201,
    });
  });
});
describe('frontend login API client', () => {
  it('sends login to the configured backend endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          user: {
            id: 'generated-user-id',
            name: 'Henry Saya',
            email: 'henry@example.com',
          },
          csrf_token: 'a'.repeat(64),
        },
      }, 200),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.loginUser({
      email: 'henry@example.com',
      password: 'existing-account-password',
      rememberMe: true,
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/auth/login');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });

    expect(JSON.parse(options.body)).toEqual({
      email: 'henry@example.com',
      password: 'existing-account-password',
    });

    expect(result.data.user.email).toBe('henry@example.com');
    expect(result.data.csrf_token).toBe('a'.repeat(64));
  });

  it('converts invalid credentials into a safe ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
        },
      }, 401),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.loginUser({
        email: 'henry@example.com',
        password: 'incorrect-password',
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    });
  });

  it('converts login network failures into NETWORK_ERROR', async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError('internal connection details'),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.loginUser({
        email: 'henry@example.com',
        password: 'existing-account-password',
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: null,
      code: 'NETWORK_ERROR',
    });
  });
});
describe('frontend session API client', () => {
  it('retrieves the current authenticated session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          user: {
            id: 'generated-user-id',
            name: 'Henry Saya',
            email: 'henry@example.com',
          },
          csrf_token: 'a'.repeat(64),
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.getCurrentSession();

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/auth/session');
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
    });

    expect(result.data.user.email).toBe('henry@example.com');
    expect(result.data.csrf_token).toBe('a'.repeat(64));
  });

  it('sends logout with the CSRF token and browser credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          status: 'logged_out',
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const csrfToken = 'b'.repeat(64);

    await client.logoutUser({ csrfToken });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/auth/logout');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    });
    expect(JSON.parse(options.body)).toEqual({});
  });

  it('rejects logout without a valid CSRF token', async () => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.logoutUser({ csrfToken: 'invalid-token' }),
    ).rejects.toThrow('A valid CSRF token is required for logout.');

    expect(fetchMock).not.toHaveBeenCalled();
  });
});


// ==========================================
// ISSUE #15: CURRENT USER PROFILE API TESTS
// ==========================================

describe('frontend current-user profile API client', () => {
  it('retrieves the authenticated user profile using the shared API client', async () => {
    const profile = {
      id: 'user-123',
      name: 'Henry Saya',
      email: 'henry@example.com',
      created_at: '2026-12-22T12:00:00.000Z',
      updated_at: '2026-12-23T12:00:00.000Z',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          user: profile,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.getCurrentUserProfile();

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/users/me');
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
    });
    expect(options.body).toBeUndefined();

    expect(result.data.user).toEqual(profile);
  });

  it('converts an expired profile session into an UNAUTHENTICATED ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication is required.',
        },
      }, 401),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.getCurrentUserProfile(),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/users/me');
  });

  it('converts unexpected profile API failures into a safe ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected server error occurred.',
        },
      }, 500),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.getCurrentUserProfile(),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    });
  });

  it('handles profile API network failures without exposing internal details', async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError('sensitive connection details'),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.getCurrentUserProfile(),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: null,
      code: 'NETWORK_ERROR',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

// ISSUE #19: RESTAURANT API CLIENT TESTS

describe('frontend restaurant API client', () => {
  it('retrieves accessible restaurants using the shared API client', async () => {
    const restaurants = [
      {
        id: 'restaurant-123',
        name: 'The Green Fork',
        status: 'active',
        created_at: '2026-12-24T10:00:00.000Z',
        updated_at: '2026-12-24T10:00:00.000Z',
        membership_role: 'owner',
      },
    ];

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          restaurants,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.getRestaurants();

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants');
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
    });
    expect(options.body).toBeUndefined();

    expect(result.data.restaurants).toEqual(restaurants);
  });

  it('creates a restaurant with the CSRF token and only the approved name field', async () => {
    const csrfToken = 'c'.repeat(64);

    const restaurant = {
      id: 'restaurant-456',
      name: 'The Green Fork',
      status: 'active',
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T10:00:00.000Z',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          restaurant,
        },
      }, 201),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.createRestaurant({
      name: '  The Green Fork  ',
      csrfToken,
      role: 'owner',
      status: 'archived',
      userId: 'untrusted-user-id',
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(JSON.parse(options.body)).toEqual({
      name: '  The Green Fork  ',
    });

    expect(JSON.parse(options.body)).not.toHaveProperty('role');
    expect(JSON.parse(options.body)).not.toHaveProperty('status');
    expect(JSON.parse(options.body)).not.toHaveProperty('userId');

    expect(result.data.restaurant).toEqual(restaurant);
  });

  it.each([
    undefined,
    null,
    '',
    'invalid-token',
    'a'.repeat(63),
    'g'.repeat(64),
  ])('rejects restaurant creation without a valid CSRF token', async (csrfToken) => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.createRestaurant({
        name: 'The Green Fork',
        csrfToken,
      }),
    ).rejects.toThrow(
      'A valid CSRF token is required to create a restaurant.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('converts restaurant validation failures into ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'INVALID_RESTAURANT_DATA',
          message: 'The restaurant name is invalid.',
        },
      }, 400),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.createRestaurant({
        name: '',
        csrfToken: 'd'.repeat(64),
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'INVALID_RESTAURANT_DATA',
      message: 'The restaurant name is invalid.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('preserves backend CSRF rejection as ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'CSRF_TOKEN_INVALID',
          message: 'The CSRF token is invalid.',
        },
      }, 403),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.createRestaurant({
        name: 'The Green Fork',
        csrfToken: 'e'.repeat(64),
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'CSRF_TOKEN_INVALID',
      message: 'The CSRF token is invalid.',
    });
  });

  it('preserves an expired restaurant-list session as UNAUTHENTICATED ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication is required.',
        },
      }, 401),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.getRestaurants(),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/restaurants');
  });
});
// ISSUE #20: RESTAURANT DETAIL, UPDATE AND ARCHIVE API TESTS

describe('frontend restaurant detail, update, and archive API client', () => {
  const restaurantId = 'restaurant/123';
  const csrfToken = 'f'.repeat(64);

  it('retrieves an individual restaurant using an encoded resource identifier', async () => {
    const restaurant = {
      id: 'restaurant-123',
      name: 'The Green Fork',
      status: 'active',
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T10:00:00.000Z',
      membership_role: 'owner',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          restaurant,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.getRestaurant(restaurantId);

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants/restaurant%2F123');
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
    });
    expect(options.body).toBeUndefined();

    expect(result.data.restaurant).toEqual(restaurant);
  });

  it.each([
    undefined,
    null,
    '',
    '   ',
    123,
  ])('rejects an invalid restaurant identifier before making a GET request', (invalidId) => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    expect(() => client.getRestaurant(invalidId)).toThrow(
      'A valid restaurant identifier is required.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('updates a restaurant name using PATCH and only the approved name field', async () => {
    const restaurant = {
      id: 'restaurant-123',
      name: 'The Green Fork Nairobi',
      status: 'active',
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T11:00:00.000Z',
      membership_role: 'owner',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          restaurant,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.updateRestaurant({
      restaurantId,
      name: 'The Green Fork Nairobi',
      csrfToken,
      role: 'staff',
      status: 'archived',
      userId: 'untrusted-user-id',
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants/restaurant%2F123');
    expect(options.method).toBe('PATCH');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(JSON.parse(options.body)).toEqual({
      name: 'The Green Fork Nairobi',
    });

    expect(JSON.parse(options.body)).not.toHaveProperty('role');
    expect(JSON.parse(options.body)).not.toHaveProperty('status');
    expect(JSON.parse(options.body)).not.toHaveProperty('userId');

    expect(result.data.restaurant).toEqual(restaurant);
  });

  it.each([
    undefined,
    null,
    '',
    'invalid-token',
    'a'.repeat(63),
    'g'.repeat(64),
  ])('rejects a restaurant update without a valid CSRF token', async (invalidToken) => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.updateRestaurant({
        restaurantId,
        name: 'The Green Fork',
        csrfToken: invalidToken,
      }),
    ).rejects.toThrow(
      'A valid CSRF token is required to update a restaurant.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid restaurant identifier before making a PATCH request', async () => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.updateRestaurant({
        restaurantId: '   ',
        name: 'The Green Fork',
        csrfToken,
      }),
    ).rejects.toThrow(
      'A valid restaurant identifier is required.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves an inaccessible or missing restaurant update as a RESTAURANT_NOT_FOUND ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'RESTAURANT_NOT_FOUND',
          message: 'The requested restaurant was not found.',
        },
      }, 404),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.updateRestaurant({
        restaurantId: 'restaurant-123',
        name: 'Updated Restaurant',
        csrfToken,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('archives a restaurant using DELETE with the CSRF token and no request body', async () => {
    const archivedRestaurant = {
      id: 'restaurant-123',
      name: 'The Green Fork',
      status: 'archived',
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T11:30:00.000Z',
      membership_role: 'owner',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          restaurant: archivedRestaurant,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.archiveRestaurant({
      restaurantId,
      csrfToken,
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants/restaurant%2F123');
    expect(options.method).toBe('DELETE');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(options.body).toBeUndefined();

    expect(result.data.restaurant).toEqual(archivedRestaurant);
    expect(result.data.restaurant.status).toBe('archived');
  });

  it.each([
    undefined,
    null,
    '',
    'invalid-token',
    'a'.repeat(63),
    'g'.repeat(64),
  ])('rejects restaurant archival without a valid CSRF token', async (invalidToken) => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.archiveRestaurant({
        restaurantId,
        csrfToken: invalidToken,
      }),
    ).rejects.toThrow(
      'A valid CSRF token is required to archive a restaurant.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid restaurant identifier before making a DELETE request', async () => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.archiveRestaurant({
        restaurantId: '',
        csrfToken,
      }),
    ).rejects.toThrow(
      'A valid restaurant identifier is required.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves an unauthorized or missing restaurant archival as a RESTAURANT_NOT_FOUND ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'RESTAURANT_NOT_FOUND',
          message: 'The requested restaurant was not found.',
        },
      }, 404),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.archiveRestaurant({
        restaurantId: 'restaurant-123',
        csrfToken,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      code: 'RESTAURANT_NOT_FOUND',
      message: 'The requested restaurant was not found.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('preserves expired session errors for detail, update, and archive requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication is required.',
        },
      }, 401),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const requests = [
      client.getRestaurant('restaurant-123'),
      client.updateRestaurant({
        restaurantId: 'restaurant-123',
        name: 'Updated Restaurant',
        csrfToken,
      }),
      client.archiveRestaurant({
        restaurantId: 'restaurant-123',
        csrfToken,
      }),
    ];

    const results = await Promise.all(
      requests.map((request) => expect(request).rejects.toMatchObject({
        name: 'ApiError',
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.',
      })),
    );

    expect(results).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    expect(fetchMock.mock.calls.map((call) => call[1].method)).toEqual([
      'GET',
      'PATCH',
      'DELETE',
    ]);
  });
});

// ISSUE #42.1A: RESTAURANT MEMBERSHIP API CLIENT TESTS

describe('frontend restaurant membership API client', () => {
  const restaurantId = 'restaurant/123';
  const membershipId = 'membership/456';
  const csrfToken = 'f'.repeat(64);

  const membership = {
    id: 'membership-123',
    restaurant_id: 'restaurant-123',
    role: 'staff',
    status: 'active',
    user: {
      id: 'user-123',
      name: 'Example Staff Member',
      email: 'staff@example.com',
    },
  };

  it('lists memberships within the encoded restaurant context', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          memberships: [membership],
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: fetchMock,
    });

    const result = await client.getRestaurantMemberships(restaurantId);

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants/restaurant%2F123/memberships');
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.headers).toEqual({
      Accept: 'application/json',
    });
    expect(options.body).toBeUndefined();

    expect(result.data.memberships).toEqual([membership]);
  });

  it('retrieves one membership using encoded restaurant and membership identifiers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          membership,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const result = await client.getRestaurantMembership(
      restaurantId,
      membershipId,
    );

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe(
      '/api/v1/restaurants/restaurant%2F123/memberships/membership%2F456',
    );
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('include');
    expect(options.body).toBeUndefined();

    expect(result.data.membership).toEqual(membership);
  });

  it('adds an existing user using only email and an approved restaurant role', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          membership,
        },
      }, 201),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const result = await client.createRestaurantMembership({
      restaurantId,
      email: 'staff@example.com',
      role: 'staff',
      csrfToken,
      userId: 'untrusted-user-id',
      status: 'revoked',
      actorUserId: 'untrusted-actor-id',
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe('/api/v1/restaurants/restaurant%2F123/memberships');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(JSON.parse(options.body)).toEqual({
      email: 'staff@example.com',
      role: 'staff',
    });

    expect(result.data.membership).toEqual(membership);
  });

  it('changes a membership role using only the approved role field', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          membership: {
            ...membership,
            role: 'administrator',
          },
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const result = await client.updateRestaurantMembershipRole({
      restaurantId,
      membershipId,
      role: 'administrator',
      csrfToken,
      status: 'revoked',
      userId: 'untrusted-user-id',
      actorUserId: 'untrusted-actor-id',
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe(
      '/api/v1/restaurants/restaurant%2F123/memberships/membership%2F456',
    );
    expect(options.method).toBe('PATCH');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(JSON.parse(options.body)).toEqual({
      role: 'administrator',
    });

    expect(result.data.membership.role).toBe('administrator');
  });

  it('suspends and reactivates memberships through their dedicated endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          membership,
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const actions = [
      {
        method: 'suspendRestaurantMembership',
        suffix: 'suspend',
      },
      {
        method: 'reactivateRestaurantMembership',
        suffix: 'reactivate',
      },
    ];

    for (const [index, action] of actions.entries()) {
      await client[action.method]({
        restaurantId,
        membershipId,
        csrfToken,
      });

      const [url, options] = fetchMock.mock.calls[index];

      expect(url).toBe(
        `/api/v1/restaurants/restaurant%2F123/memberships/membership%2F456/${action.suffix}`,
      );
      expect(options.method).toBe('POST');
      expect(options.credentials).toBe('include');

      expect(options.headers).toEqual({
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      });

      expect(JSON.parse(options.body)).toEqual({});
    }

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('revokes membership access using DELETE without sending a request body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        data: {
          membership: {
            ...membership,
            status: 'revoked',
          },
        },
      }),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const result = await client.revokeRestaurantMembership({
      restaurantId,
      membershipId,
      csrfToken,
    });

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe(
      '/api/v1/restaurants/restaurant%2F123/memberships/membership%2F456',
    );
    expect(options.method).toBe('DELETE');
    expect(options.credentials).toBe('include');

    expect(options.headers).toEqual({
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    });

    expect(options.body).toBeUndefined();
    expect(result.data.membership.status).toBe('revoked');
  });

  it.each([
    undefined,
    null,
    '',
    'invalid-token',
    'a'.repeat(63),
    'g'.repeat(64),
  ])('rejects membership mutations without a valid CSRF token', async (invalidToken) => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    const common = {
      restaurantId: 'restaurant-123',
      membershipId: 'membership-123',
      csrfToken: invalidToken,
    };

    const operations = [
      () => client.createRestaurantMembership({
        ...common,
        email: 'staff@example.com',
        role: 'staff',
      }),
      () => client.updateRestaurantMembershipRole({
        ...common,
        role: 'staff',
      }),
      () => client.suspendRestaurantMembership(common),
      () => client.reactivateRestaurantMembership(common),
      () => client.revokeRestaurantMembership(common),
    ];

    for (const operation of operations) {
      await expect(operation()).rejects.toThrow(
        'A valid CSRF token is required to manage restaurant memberships.',
      );
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects invalid restaurant and membership identifiers before making requests', async () => {
    const fetchMock = vi.fn();

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    expect(() => client.getRestaurantMemberships('   ')).toThrow(
      'A valid restaurant identifier is required.',
    );

    expect(() => client.getRestaurantMembership(
      'restaurant-123',
      '',
    )).toThrow(
      'A valid membership identifier is required.',
    );

    await expect(
      client.createRestaurantMembership({
        restaurantId: ' ',
        email: 'staff@example.com',
        role: 'staff',
        csrfToken,
      }),
    ).rejects.toThrow(
      'A valid restaurant identifier is required.',
    );

    await expect(
      client.revokeRestaurantMembership({
        restaurantId: 'restaurant-123',
        membershipId: ' ',
        csrfToken,
      }),
    ).rejects.toThrow(
      'A valid membership identifier is required.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves duplicate membership conflicts as a structured ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        error: {
          code: 'MEMBERSHIP_CONFLICT',
          message: 'The user already has a membership in this restaurant.',
        },
      }, 409),
    );

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(
      client.createRestaurantMembership({
        restaurantId: 'restaurant-123',
        email: 'staff@example.com',
        role: 'staff',
        csrfToken,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'MEMBERSHIP_CONFLICT',
      message: 'The user already has a membership in this restaurant.',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
