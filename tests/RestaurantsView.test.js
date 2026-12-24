import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  flushPromises,
  mount,
} from '@vue/test-utils';

const restaurantMocks = vi.hoisted(() => ({
  getRestaurants: vi.fn(),
  createRestaurant: vi.fn(),
  invalidateSession: vi.fn(),
  authState: {
    csrfToken: 'a'.repeat(64),
  },
}));

vi.mock('../src/services/api.js', () => ({
  getRestaurants: restaurantMocks.getRestaurants,
  createRestaurant: restaurantMocks.createRestaurant,
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: {
    state: restaurantMocks.authState,
    invalidateSession: restaurantMocks.invalidateSession,
  },
}));

import RestaurantsView from '../src/views/RestaurantsView.vue';

const validRestaurant = (overrides = {}) => ({
  id: 'restaurant-123',
  name: 'The Green Fork',
  status: 'active',
  membership_role: 'owner',
  created_at: '2026-12-24T10:00:00.000Z',
  updated_at: '2026-12-24T10:00:00.000Z',
  ...overrides,
});

function mountRestaurants({ query = {} } = {}) {
  const replace = vi.fn().mockResolvedValue(undefined);

  const wrapper = mount(RestaurantsView, {
    global: {
      mocks: {
        $router: {
          replace,
        },
        $route: {
          query,
        },
      },
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :data-route-name="to.name" :data-restaurant-id="to.params.id"><slot /></a>',
        },
      },
    },
  });

  return {
    wrapper,
    replace,
  };
}

describe('RestaurantsView', () => {
  let mountedWrappers = [];

  beforeEach(() => {
    restaurantMocks.getRestaurants.mockReset();
    restaurantMocks.createRestaurant.mockReset();
    restaurantMocks.invalidateSession.mockReset();

    restaurantMocks.authState.csrfToken = 'a'.repeat(64);

    restaurantMocks.getRestaurants.mockResolvedValue({
      data: {
        restaurants: [],
      },
    });

    mountedWrappers = [];
  });

  afterEach(() => {
    mountedWrappers.forEach((wrapper) => wrapper.unmount());
  });

  function createRestaurantsWrapper(options) {
    const result = mountRestaurants(options);
    mountedWrappers.push(result.wrapper);
    return result;
  }

  it('shows loading while the restaurant request is pending and prevents duplicate requests', async () => {
    let resolveRequest;

    restaurantMocks.getRestaurants.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const { wrapper } = createRestaurantsWrapper();

    expect(wrapper.find('[data-test="restaurants-loading"]').exists()).toBe(true);
    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(1);

    await wrapper.vm.loadRestaurants();

    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(1);

    resolveRequest({
      data: {
        restaurants: [
          validRestaurant(),
        ],
      },
    });

    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="restaurant-card"]').exists()).toBe(true);
  });

  it('renders accessible restaurants using only explicitly approved fields', async () => {
    restaurantMocks.getRestaurants.mockResolvedValue({
      data: {
        restaurants: [
          validRestaurant({
            name: '  The Green Fork  ',
            password: 'PRIVATE_PASSWORD_VALUE',
            internal_notes: 'PRIVATE_INTERNAL_VALUE',
            user_id: 'PRIVATE_USER_ID',
            secret_token: 'PRIVATE_TOKEN_VALUE',
          }),
        ],
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-test="restaurant-card"]')).toHaveLength(1);

    expect(wrapper.vm.restaurants).toEqual([
      {
        id: 'restaurant-123',
        name: 'The Green Fork',
        status: 'active',
        membership_role: 'owner',
      },
    ]);

    expect(wrapper.text()).toContain('The Green Fork');
    expect(wrapper.text()).toContain('Active');
    expect(wrapper.text()).toContain('Owner');

    const renderedText = wrapper.text();

    expect(renderedText).not.toContain('PRIVATE_PASSWORD_VALUE');
    expect(renderedText).not.toContain('PRIVATE_INTERNAL_VALUE');
    expect(renderedText).not.toContain('PRIVATE_USER_ID');
    expect(renderedText).not.toContain('PRIVATE_TOKEN_VALUE');
  });

  it('shows an empty state when the user has no accessible restaurants', async () => {
    restaurantMocks.getRestaurants.mockResolvedValue({
      data: {
        restaurants: [],
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-empty"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(false);
  });

  it('prevents creation while a manual restaurant-list refresh is pending', async () => {
    let resolveRefresh;

    restaurantMocks.getRestaurants
      .mockResolvedValueOnce({
        data: {
          restaurants: [
            validRestaurant(),
          ],
        },
      })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
      );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'Another Restaurant',
    );

    const refreshRequest = wrapper.vm.loadRestaurants();

    await wrapper.vm.$nextTick();

    expect(wrapper.vm.status).toBe('loading');
    expect(wrapper.vm.restaurantRequestInProgress).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-name-input"]').element.disabled,
    ).toBe(true);

    expect(
      wrapper.find('[data-test="create-restaurant-button"]').element.disabled,
    ).toBe(true);

    await wrapper.vm.createRestaurant();

    expect(restaurantMocks.createRestaurant).not.toHaveBeenCalled();

    resolveRefresh({
      data: {
        restaurants: [
          validRestaurant(),
        ],
      },
    });

    await refreshRequest;
    await flushPromises();

    expect(wrapper.vm.status).toBe('success');
    expect(wrapper.vm.restaurantRequestInProgress).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-name-input"]').element.disabled,
    ).toBe(false);

    expect(
      wrapper.find('[data-test="create-restaurant-button"]').element.disabled,
    ).toBe(false);
  });
  it('shows a safe error and successfully retries a failed restaurant request', async () => {
    restaurantMocks.getRestaurants
      .mockRejectedValueOnce(
        Object.assign(new Error('Private database diagnostic'), {
          status: 500,
          code: 'INTERNAL_SERVER_ERROR',
        }),
      )
      .mockResolvedValueOnce({
        data: {
          restaurants: [
            validRestaurant(),
          ],
        },
      });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-error"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("We couldn't load your restaurants");
    expect(wrapper.text()).not.toContain('Private database diagnostic');

    await wrapper.find('[data-test="retry-restaurants-button"]').trigger('click');
    await flushPromises();

    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);
  });

  it('shows a connection-specific message for restaurant network errors', async () => {
    restaurantMocks.getRestaurants.mockRejectedValue(
      Object.assign(new Error('Private network diagnostic'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-error"]').exists()).toBe(true);

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain('Private network diagnostic');
  });

  it('shows a safe error when the restaurant API response has an invalid shape', async () => {
    restaurantMocks.getRestaurants.mockResolvedValue({
      data: {
        restaurants: 'not-an-array',
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="restaurants-error"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Your restaurants could not be loaded');
  });

  it('requires a non-empty trimmed restaurant name before submitting', async () => {
    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue('   ');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-name-error"]').text()).toBe(
      'Enter a restaurant name.',
    );

    expect(restaurantMocks.createRestaurant).not.toHaveBeenCalled();
  });

  it('creates a restaurant and refreshes the accessible restaurant list', async () => {
    const createdRestaurant = validRestaurant({
      id: 'restaurant-created',
      name: 'The Green Fork',
      membership_role: 'owner',
    });

    restaurantMocks.getRestaurants
      .mockResolvedValueOnce({
        data: {
          restaurants: [],
        },
      })
      .mockResolvedValueOnce({
        data: {
          restaurants: [
            createdRestaurant,
          ],
        },
      });

    restaurantMocks.createRestaurant.mockResolvedValue({
      data: {
        restaurant: createdRestaurant,
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      '  The Green Fork  ',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(restaurantMocks.createRestaurant).toHaveBeenCalledOnce();

    expect(restaurantMocks.createRestaurant).toHaveBeenCalledWith({
      name: 'The Green Fork',
      csrfToken: 'a'.repeat(64),
    });

    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(2);

    expect(wrapper.find('[data-test="restaurant-create-success"]').text()).toBe(
      'The Green Fork was created successfully.',
    );

    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('The Green Fork');

    expect(wrapper.find('[data-test="restaurant-name-input"]').element.value).toBe('');
  });

  it('prevents duplicate restaurant creation while the first request is pending', async () => {
    const createdRestaurant = validRestaurant({
      id: 'restaurant-pending',
      name: 'Pending Restaurant',
    });

    let resolveCreation;

    restaurantMocks.getRestaurants
      .mockResolvedValueOnce({
        data: {
          restaurants: [],
        },
      })
      .mockResolvedValueOnce({
        data: {
          restaurants: [
            createdRestaurant,
          ],
        },
      });

    restaurantMocks.createRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveCreation = resolve;
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'Pending Restaurant',
    );

    const firstRequest = wrapper.vm.createRestaurant();

    expect(wrapper.vm.createRequestInProgress).toBe(true);

    await wrapper.vm.createRestaurant();

    expect(restaurantMocks.createRestaurant).toHaveBeenCalledOnce();

    resolveCreation({
      data: {
        restaurant: createdRestaurant,
      },
    });

    await firstRequest;
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-create-success"]').exists()).toBe(true);
    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(2);
  });

  it('shows a safe validation message when the backend rejects restaurant data', async () => {
    restaurantMocks.createRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database validation detail'), {
        status: 400,
        code: 'INVALID_RESTAURANT_DATA',
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-create-error"]').exists()).toBe(true);

    expect(wrapper.text()).toContain(
      'Enter a valid restaurant name and try again.',
    );

    expect(wrapper.text()).not.toContain('Private database validation detail');
  });

  it('shows a safe message when the backend rejects the CSRF token', async () => {
    restaurantMocks.createRestaurant.mockRejectedValue(
      Object.assign(new Error('Private CSRF diagnostic'), {
        status: 403,
        code: 'CSRF_TOKEN_INVALID',
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-create-error"]').exists()).toBe(true);

    expect(wrapper.text()).toContain(
      'We could not verify your request. Refresh the page and try again.',
    );

    expect(wrapper.text()).not.toContain('Private CSRF diagnostic');
  });

  it('shows a connection-specific message when restaurant creation fails on the network', async () => {
    restaurantMocks.createRestaurant.mockRejectedValue(
      Object.assign(new Error('Private network diagnostic'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-create-error"]').exists()).toBe(true);

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain('Private network diagnostic');
  });

  it('invalidates authentication and redirects when the restaurant list session expires', async () => {
    restaurantMocks.getRestaurants.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );

    const { wrapper, replace } = createRestaurantsWrapper();
    await flushPromises();

    expect(restaurantMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: '/restaurants',
      },
    });

    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="restaurants-error"]').exists()).toBe(false);
  });

  it('invalidates authentication and redirects when restaurant creation session expires', async () => {
    restaurantMocks.createRestaurant.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );

    const { wrapper, replace } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(restaurantMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: '/restaurants',
      },
    });

    expect(wrapper.find('[data-test="restaurant-create-error"]').exists()).toBe(false);
  });

  it('disables manual refresh while restaurant creation is pending', async () => {
    const createdRestaurant = validRestaurant({
      id: 'restaurant-created',
      name: 'The Green Fork',
      membership_role: 'owner',
    });

    let resolveCreation;

    restaurantMocks.getRestaurants
      .mockResolvedValueOnce({
        data: {
          restaurants: [],
        },
      })
      .mockResolvedValueOnce({
        data: {
          restaurants: [
            createdRestaurant,
          ],
        },
      });

    restaurantMocks.createRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveCreation = resolve;
      }),
    );

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    const creationRequest = wrapper.vm.createRestaurant();

    await wrapper.vm.$nextTick();

    const refreshButton = wrapper.find(
      '[data-test="refresh-restaurants-button"]',
    );

    expect(refreshButton.exists()).toBe(true);
    expect(refreshButton.element.disabled).toBe(true);
    expect(restaurantMocks.createRestaurant).toHaveBeenCalledOnce();

    resolveCreation({
      data: {
        restaurant: createdRestaurant,
      },
    });

    await creationRequest;
    await flushPromises();

    expect(restaurantMocks.getRestaurants).toHaveBeenCalledTimes(2);
    expect(refreshButton.element.disabled).toBe(false);
    expect(wrapper.text()).toContain('The Green Fork');
  });
  it('keeps the created restaurant visible and reports a failed list refresh', async () => {
    const createdRestaurant = validRestaurant({
      id: 'restaurant-created',
      name: 'The Green Fork',
      membership_role: 'owner',
    });

    restaurantMocks.getRestaurants
      .mockResolvedValueOnce({
        data: {
          restaurants: [],
        },
      })
      .mockRejectedValueOnce(
        Object.assign(new Error('Private refresh diagnostic'), {
          status: 500,
          code: 'INTERNAL_SERVER_ERROR',
        }),
      );

    restaurantMocks.createRestaurant.mockResolvedValue({
      data: {
        restaurant: createdRestaurant,
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Green Fork',
    );

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-test="restaurant-create-success"]').exists()).toBe(true);

    expect(wrapper.find('[data-test="restaurant-refresh-warning"]').exists()).toBe(true);

    expect(wrapper.text()).toContain(
      'The restaurant was created, but the list could not be refreshed.',
    );

    expect(wrapper.text()).toContain('The Green Fork');
    expect(wrapper.find('[data-test="restaurants-list"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('Private refresh diagnostic');
  });

  it('shows the archive success message after returning to the listing', async () => {
    const { wrapper, replace } = createRestaurantsWrapper({
      query: {
        archived: 'success',
        filter: 'active',
      },
    });

    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-archive-success"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-archive-success"]').text(),
    ).toBe(
      'Restaurant archived successfully. It is no longer in your active restaurant list.',
    );

    expect(replace).toHaveBeenCalledWith({
      name: 'restaurants',
      query: {
        filter: 'active',
      },
    });

    await flushPromises();

    expect(restaurantMocks.getRestaurants).toHaveBeenCalledOnce();
    expect(wrapper.find('[data-test="restaurants-empty"]').exists()).toBe(true);
  });

  it('does not show archive success feedback without the archive query flag', async () => {
    const { wrapper, replace } = createRestaurantsWrapper();

    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-archive-success"]').exists(),
    ).toBe(false);

    expect(replace).not.toHaveBeenCalled();
    expect(restaurantMocks.getRestaurants).toHaveBeenCalledOnce();
  });
  it('provides the correct details route for every accessible restaurant', async () => {
    restaurantMocks.getRestaurants.mockResolvedValue({
      data: {
        restaurants: [
          {
            id: 'restaurant-123',
            name: 'The Green Fork',
            status: 'active',
            membership_role: 'owner',
          },
          {
            id: 'restaurant-456',
            name: 'The Blue Spoon',
            status: 'active',
            membership_role: 'staff',
          },
        ],
      },
    });

    const { wrapper } = createRestaurantsWrapper();
    await flushPromises();

    const links = wrapper.findAll(
      '[data-test="restaurant-details-link"]',
    );

    expect(links).toHaveLength(2);

    expect(links[0].text()).toBe('View details');
    expect(links[0].attributes('data-route-name')).toBe(
      'restaurant-details',
    );
    expect(links[0].attributes('data-restaurant-id')).toBe(
      'restaurant-123',
    );

    expect(links[1].attributes('data-route-name')).toBe(
      'restaurant-details',
    );
    expect(links[1].attributes('data-restaurant-id')).toBe(
      'restaurant-456',
    );
  });});
