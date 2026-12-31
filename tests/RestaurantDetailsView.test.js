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
  getRestaurant: vi.fn(),
  updateRestaurant: vi.fn(),
  archiveRestaurant: vi.fn(),
  invalidateSession: vi.fn(),
  authState: {
    csrfToken: 'a'.repeat(64),
  },
}));

vi.mock('../src/services/api.js', () => ({
  getRestaurant: restaurantMocks.getRestaurant,
  updateRestaurant: restaurantMocks.updateRestaurant,
  archiveRestaurant: restaurantMocks.archiveRestaurant,
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: {
    state: restaurantMocks.authState,
    invalidateSession: restaurantMocks.invalidateSession,
  },
}));

import RestaurantDetailsView from '../src/views/RestaurantDetailsView.vue';

const validRestaurant = (overrides = {}) => ({
  id: 'restaurant-123',
  name: 'The Green Fork',
  status: 'active',
  membership_role: 'owner',
  created_at: '2026-12-24T10:00:00.000Z',
  updated_at: '2026-12-24T11:00:00.000Z',
  ...overrides,
});

function mountRestaurantDetails({
  id = 'restaurant-123',
  fullPath = `/restaurants/${id}?tab=details`,
} = {}) {
  const replace = vi.fn().mockResolvedValue(undefined);

  const wrapper = mount(RestaurantDetailsView, {
    attachTo: document.body,
    props: {
      id,
    },
    global: {
      mocks: {
        $router: {
          replace,
        },
        $route: {
          fullPath,
        },
      },
      stubs: {
        RouterLink: true,
      },
    },
  });

  return {
    wrapper,
    replace,
  };
}

describe('RestaurantDetailsView', () => {
  let mountedWrappers = [];

  beforeEach(() => {
    restaurantMocks.getRestaurant.mockReset();
    restaurantMocks.updateRestaurant.mockReset();
    restaurantMocks.archiveRestaurant.mockReset();
    restaurantMocks.invalidateSession.mockReset();
    restaurantMocks.authState.csrfToken = 'a'.repeat(64);

    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant(),
      },
    });

    mountedWrappers = [];
  });

  afterEach(() => {
    mountedWrappers.forEach((wrapper) => wrapper.unmount());
  });

  function createRestaurantDetailsWrapper(options) {
    const result = mountRestaurantDetails(options);
    mountedWrappers.push(result.wrapper);
    return result;
  }

  it('shows a loading state while the restaurant request is pending', () => {
    restaurantMocks.getRestaurant.mockReturnValue(
      new Promise(() => {}),
    );

    const { wrapper } = createRestaurantDetailsWrapper();

    expect(
      wrapper.find('[data-test="restaurant-details-loading"]').exists(),
    ).toBe(true);

    expect(restaurantMocks.getRestaurant).toHaveBeenCalledOnce();
    expect(restaurantMocks.getRestaurant).toHaveBeenCalledWith(
      'restaurant-123',
    );
  });

  it('renders restaurant details using only explicitly approved fields', async () => {
    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          name: '  The Green Fork  ',
          password: 'PRIVATE_PASSWORD_VALUE',
          password_hash: 'PRIVATE_HASH_VALUE',
          internal_notes: 'PRIVATE_INTERNAL_VALUE',
          user_id: 'PRIVATE_USER_ID',
          secret_token: 'PRIVATE_TOKEN_VALUE',
        }),
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-content"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-name"]').text(),
    ).toBe('The Green Fork');

    expect(
      wrapper.find('[data-test="restaurant-id"]').text(),
    ).toBe('restaurant-123');

    expect(
      wrapper.find('[data-test="restaurant-status"]').text(),
    ).toBe('Active');

    expect(
      wrapper.find('[data-test="restaurant-membership-role"]').text(),
    ).toBe('Owner');

    expect(
      wrapper.find('[data-test="restaurant-created-at"]').attributes('datetime'),
    ).toBe('2026-12-24T10:00:00.000Z');

    expect(
      wrapper.find('[data-test="restaurant-updated-at"]').attributes('datetime'),
    ).toBe('2026-12-24T11:00:00.000Z');

    expect(wrapper.vm.restaurant).toEqual({
      id: 'restaurant-123',
      name: 'The Green Fork',
      status: 'active',
      membershipRole: 'owner',
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T11:00:00.000Z',
    });

    const renderedText = wrapper.text();

    expect(renderedText).not.toContain('PRIVATE_PASSWORD_VALUE');
    expect(renderedText).not.toContain('PRIVATE_HASH_VALUE');
    expect(renderedText).not.toContain('PRIVATE_INTERNAL_VALUE');
    expect(renderedText).not.toContain('PRIVATE_USER_ID');
    expect(renderedText).not.toContain('PRIVATE_TOKEN_VALUE');
  });

  it('omits optional metadata when the API does not provide it', async () => {
    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          status: undefined,
          membership_role: undefined,
          created_at: undefined,
          updated_at: undefined,
        }),
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-content"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-status"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-membership-role"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-created-at"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-updated-at"]').exists(),
    ).toBe(false);
  });

  it('shows a safe error when the API returns an empty restaurant response', async () => {
    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: null,
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'The server returned an unexpected restaurant response.',
    );
  });

  it('rejects a response for a different restaurant identifier', async () => {
    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          id: 'another-restaurant',
        }),
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).not.toContain('The Green Fork');
  });

  it.each([
    [
      'HTTP 404',
      {
        status: 404,
      },
    ],
    [
      'the restaurant-not-found error code',
      {
        code: 'RESTAURANT_NOT_FOUND',
      },
    ],
  ])('shows the same unavailable state for %s', async (label, errorProperties) => {
    restaurantMocks.getRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), errorProperties),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-not-found"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain('Restaurant unavailable');
    expect(wrapper.text()).toContain(
      'This restaurant is unavailable or you do not have permission to view it.',
    );

    expect(wrapper.text()).not.toContain('Private database diagnostic');
    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(false);
  });

  it('shows a safe error for unexpected server failures', async () => {
    restaurantMocks.getRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), {
        status: 500,
        code: 'INTERNAL_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'The restaurant details could not be loaded right now.',
    );

    expect(wrapper.text()).not.toContain('Private database diagnostic');
  });

  it('shows a connection-specific message for network failures', async () => {
    restaurantMocks.getRestaurant.mockRejectedValue(
      Object.assign(new Error('Private network diagnostic'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain('Private network diagnostic');
  });

  it.each([
    [
      'HTTP 401',
      {
        status: 401,
      },
    ],
    [
      'the unauthenticated error code',
      {
        code: 'UNAUTHENTICATED',
      },
    ],
  ])('invalidates the session and redirects to login for %s', async (label, errorProperties) => {
    restaurantMocks.getRestaurant.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), errorProperties),
    );

    const fullPath = '/restaurants/restaurant-123?tab=details#overview';
    const { wrapper, replace } = createRestaurantDetailsWrapper({
      fullPath,
    });

    await flushPromises();

    expect(restaurantMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: fullPath,
      },
    });

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-details-not-found"]').exists(),
    ).toBe(false);
  });

  it('retries a failed request and renders the restaurant after success', async () => {
    restaurantMocks.getRestaurant
      .mockRejectedValueOnce(
        Object.assign(new Error('Temporary failure'), {
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
        }),
      )
      .mockResolvedValueOnce({
        data: {
          restaurant: validRestaurant(),
        },
      });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-error"]').exists(),
    ).toBe(true);

    await wrapper.find('[data-test="retry-restaurant-details"]').trigger('click');
    await flushPromises();

    expect(restaurantMocks.getRestaurant).toHaveBeenCalledTimes(2);

    expect(
      wrapper.find('[data-test="restaurant-details-content"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain('The Green Fork');
  });

  it('loads the new restaurant when the route identifier changes', async () => {
    restaurantMocks.getRestaurant
      .mockResolvedValueOnce({
        data: {
          restaurant: validRestaurant(),
        },
      })
      .mockResolvedValueOnce({
        data: {
          restaurant: validRestaurant({
            id: 'restaurant-456',
            name: 'The Blue Spoon',
          }),
        },
      });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(wrapper.text()).toContain('The Green Fork');

    await wrapper.setProps({
      id: 'restaurant-456',
    });
    await flushPromises();

    expect(restaurantMocks.getRestaurant).toHaveBeenCalledTimes(2);
    expect(restaurantMocks.getRestaurant).toHaveBeenLastCalledWith(
      'restaurant-456',
    );

    expect(wrapper.text()).toContain('The Blue Spoon');
    expect(wrapper.text()).not.toContain('The Green Fork');

    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
  });

  it('ignores an earlier response when the route changes before it finishes', async () => {
    let resolveFirstRequest;
    let resolveSecondRequest;

    restaurantMocks.getRestaurant
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirstRequest = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecondRequest = resolve;
        }),
      );

    const { wrapper } = createRestaurantDetailsWrapper();

    expect(
      wrapper.find('[data-test="restaurant-details-loading"]').exists(),
    ).toBe(true);

    await wrapper.setProps({
      id: 'restaurant-456',
    });

    expect(restaurantMocks.getRestaurant).toHaveBeenCalledTimes(2);

    resolveSecondRequest({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'The Blue Spoon',
        }),
      },
    });

    await flushPromises();

    expect(wrapper.text()).toContain('The Blue Spoon');
    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');

    resolveFirstRequest({
      data: {
        restaurant: validRestaurant(),
      },
    });

    await flushPromises();

    expect(wrapper.text()).toContain('The Blue Spoon');
    expect(wrapper.text()).not.toContain('The Green Fork');
    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
  });

  it('ignores a pending response after the component is unmounted', async () => {
    let resolveRequest;

    restaurantMocks.getRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();

    expect(
      wrapper.find('[data-test="restaurant-details-loading"]').exists(),
    ).toBe(true);

    wrapper.unmount();

    resolveRequest({
      data: {
        restaurant: validRestaurant(),
      },
    });

    await flushPromises();

    expect(wrapper.vm.restaurant).toBeNull();
    expect(restaurantMocks.invalidateSession).not.toHaveBeenCalled();
  });

  it.each(['owner', 'administrator'])(
    'allows %s members to edit the restaurant name',
    async (membershipRole) => {
      restaurantMocks.getRestaurant.mockResolvedValue({
        data: {
          restaurant: validRestaurant({
            membership_role: membershipRole,
          }),
        },
      });

      const { wrapper } = createRestaurantDetailsWrapper();
      await flushPromises();

      expect(wrapper.vm.canEdit).toBe(true);

      expect(
        wrapper.find('[data-test="open-restaurant-edit"]').exists(),
      ).toBe(true);

      await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

      expect(
        wrapper.find('[data-test="restaurant-edit-form"]').exists(),
      ).toBe(true);

      expect(
        wrapper.find('[data-test="restaurant-name-input"]').element.value,
      ).toBe('The Green Fork');
    },
  );

  it('does not expose edit controls to Staff members', async () => {
    restaurantMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          membership_role: 'staff',
        }),
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(wrapper.vm.canEdit).toBe(false);

    expect(
      wrapper.find('[data-test="open-restaurant-edit"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="restaurant-edit-form"]').exists(),
    ).toBe(false);
  });

  it('allows an authorized user to cancel editing without changing restaurant details', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'Unsaved Restaurant Name',
    );

    await wrapper.find('[data-test="cancel-restaurant-edit"]').trigger('click');

    expect(wrapper.vm.isEditing).toBe(false);
    expect(wrapper.vm.restaurant.name).toBe('The Green Fork');

    expect(
      wrapper.find('[data-test="restaurant-edit-form"]').exists(),
    ).toBe(false);

    expect(restaurantMocks.updateRestaurant).not.toHaveBeenCalled();
  });

  it('rejects an empty restaurant name without sending an update', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue('   ');
    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');

    expect(
      wrapper.find('[data-test="restaurant-name-error"]').text(),
    ).toBe('Enter a restaurant name.');

    expect(restaurantMocks.updateRestaurant).not.toHaveBeenCalled();
    expect(wrapper.vm.isEditing).toBe(true);
  });

  it('closes editing without an API request when the name is unchanged', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      '  The Green Fork  ',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');

    expect(restaurantMocks.updateRestaurant).not.toHaveBeenCalled();
    expect(wrapper.vm.isEditing).toBe(false);
    expect(wrapper.vm.restaurant.name).toBe('The Green Fork');
  });

  it('submits a trimmed name with the restaurant identifier and CSRF token', async () => {
    restaurantMocks.updateRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          name: 'The Blue Spoon',
          updated_at: '2026-12-24T12:00:00.000Z',
        }),
      },
    });

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      '  The Blue Spoon  ',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(restaurantMocks.updateRestaurant).toHaveBeenCalledOnce();

    expect(restaurantMocks.updateRestaurant).toHaveBeenCalledWith({
      restaurantId: 'restaurant-123',
      name: 'The Blue Spoon',
      csrfToken: 'a'.repeat(64),
    });

    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');

    expect(
      wrapper.find('[data-test="restaurant-name"]').text(),
    ).toBe('The Blue Spoon');

    expect(
      wrapper.find('[data-test="restaurant-update-success"]').text(),
    ).toBe('Restaurant name updated successfully.');

    expect(
      wrapper.find('[data-test="restaurant-edit-form"]').exists(),
    ).toBe(false);

    expect(wrapper.vm.isEditing).toBe(false);
  });

  it('shows a safe message and keeps the edit form open when an update fails', async () => {
    restaurantMocks.updateRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), {
        status: 500,
        code: 'INTERNAL_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-update-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'The restaurant name could not be updated right now.',
    );

    expect(wrapper.text()).not.toContain('Private database diagnostic');
    expect(wrapper.vm.isEditing).toBe(true);
    expect(wrapper.vm.restaurant.name).toBe('The Green Fork');
    expect(wrapper.vm.updateRequestInProgress).toBe(false);
  });

  it('shows a safe validation message when the backend rejects an update', async () => {
    restaurantMocks.updateRestaurant.mockRejectedValue(
      Object.assign(new Error('Private validation diagnostic'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain(
      'Enter a valid restaurant name and try again.',
    );

    expect(wrapper.text()).not.toContain('Private validation diagnostic');
    expect(wrapper.vm.isEditing).toBe(true);
  });

  it('shows a connection-specific update error for network failures', async () => {
    restaurantMocks.updateRestaurant.mockRejectedValue(
      Object.assign(new Error('Private network diagnostic'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain('Private network diagnostic');
    expect(wrapper.vm.isEditing).toBe(true);
  });

  it('shows the unavailable state when an update discovers the restaurant is inaccessible', async () => {
    restaurantMocks.updateRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), {
        status: 404,
        code: 'RESTAURANT_NOT_FOUND',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-not-found"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-details-content"]').exists(),
    ).toBe(false);

    expect(wrapper.vm.restaurant).toBeNull();
  });

  it('invalidates the session and redirects to login when an update receives an unauthenticated response', async () => {
    restaurantMocks.updateRestaurant.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );

    const fullPath = '/restaurants/restaurant-123?tab=details';
    const { wrapper, replace } = createRestaurantDetailsWrapper({
      fullPath,
    });

    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    await wrapper.find('[data-test="restaurant-edit-form"]').trigger('submit');
    await flushPromises();

    expect(restaurantMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: fullPath,
      },
    });

    expect(
      wrapper.find('[data-test="restaurant-update-error"]').exists(),
    ).toBe(false);
  });

  it('prevents duplicate update requests while a save is pending', async () => {
    let resolveUpdate;

    restaurantMocks.updateRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'The Blue Spoon',
    );

    const firstSave = wrapper.vm.saveRestaurantName();
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.updateRequestInProgress).toBe(true);

    expect(
      wrapper.find('[data-test="save-restaurant-name"]').element.disabled,
    ).toBe(true);

    await wrapper.vm.saveRestaurantName();

    expect(restaurantMocks.updateRestaurant).toHaveBeenCalledOnce();

    resolveUpdate({
      data: {
        restaurant: validRestaurant({
          name: 'The Blue Spoon',
        }),
      },
    });

    await firstSave;
    await flushPromises();

    expect(wrapper.vm.updateRequestInProgress).toBe(false);
    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');
  });

  it('ignores an update response when the user navigates to another restaurant', async () => {
    let resolveUpdate;

    restaurantMocks.updateRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-restaurant-edit"]').trigger('click');

    await wrapper.find('[data-test="restaurant-name-input"]').setValue(
      'Old Restaurant Updated Name',
    );

    const updatePromise = wrapper.vm.saveRestaurantName();

    restaurantMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'The Blue Spoon',
        }),
      },
    });

    await wrapper.setProps({
      id: 'restaurant-456',
    });

    await flushPromises();

    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');

    resolveUpdate({
      data: {
        restaurant: validRestaurant({
          name: 'Old Restaurant Updated Name',
        }),
      },
    });

    await updatePromise;
    await flushPromises();

    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');
    expect(wrapper.text()).not.toContain('Old Restaurant Updated Name');
  });
  it.each([
    ['owner', 'active', true],
    ['administrator', 'active', false],
    ['staff', 'active', false],
    ['owner', 'archived', false],
  ])(
    'archive permission for role %s and status %s is %s',
    async (membershipRole, status, canArchive) => {
      restaurantMocks.getRestaurant.mockResolvedValue({
        data: {
          restaurant: validRestaurant({
            membership_role: membershipRole,
            status,
          }),
        },
      });

      const { wrapper } = createRestaurantDetailsWrapper();
      await flushPromises();

      expect(wrapper.vm.canArchive).toBe(canArchive);

      expect(
        wrapper.find('[data-test="open-archive-confirmation"]').exists(),
      ).toBe(canArchive);
    },
  );

  it('requires explicit confirmation before sending an archive request', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(false);

    await wrapper.vm.archiveCurrentRestaurant();

    expect(restaurantMocks.archiveRestaurant).not.toHaveBeenCalled();
  });

  it('shows the archive confirmation dialog and explains that records are retained', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    expect(
      wrapper.find('[data-test="archive-confirmation-dialog"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain('Archive this restaurant?');
    expect(wrapper.text()).toContain('The Green Fork');
    expect(wrapper.text()).toContain(
      'historical records and membership records will be retained.',
    );

    expect(wrapper.text()).toContain('Confirm archive');
    expect(wrapper.text()).toContain('Cancel');

    expect(restaurantMocks.archiveRestaurant).not.toHaveBeenCalled();
  });

  it('allows the Owner to cancel archive confirmation without making an API request', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="cancel-restaurant-archive"]').trigger('click');

    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(false);

    expect(
      wrapper.find('[data-test="archive-confirmation-dialog"]').exists(),
    ).toBe(false);

    expect(restaurantMocks.archiveRestaurant).not.toHaveBeenCalled();
  });

  it('archives the restaurant with its ID and CSRF token after confirmation', async () => {
    restaurantMocks.archiveRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          status: 'archived',
        }),
      },
    });

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(restaurantMocks.archiveRestaurant).toHaveBeenCalledOnce();

    expect(restaurantMocks.archiveRestaurant).toHaveBeenCalledWith({
      restaurantId: 'restaurant-123',
      csrfToken: 'a'.repeat(64),
    });

    expect(wrapper.vm.restaurant.status).toBe('archived');
    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(false);

    expect(wrapper.vm.archiveSuccessMessage).toBe(
      'The Green Fork was archived successfully.',
    );

    expect(
      wrapper.find('[data-test="restaurant-archive-success"]').exists(),
    ).toBe(true);

    expect(replace).toHaveBeenCalledWith({
      name: 'restaurants',
      query: {
        archived: 'success',
      },
    });
  });

  it('does not navigate away when the server does not confirm archived status', async () => {
    restaurantMocks.archiveRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          status: 'active',
        }),
      },
    });

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(wrapper.vm.restaurant.status).toBe('active');
    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(true);

    expect(
      wrapper.find('[data-test="restaurant-archive-error"]').text(),
    ).toContain('The server did not confirm');

    expect(replace).not.toHaveBeenCalled();
    expect(wrapper.vm.archiveRequestInProgress).toBe(false);
  });

  it('shows a safe archive error and keeps confirmation available after a server failure', async () => {
    restaurantMocks.archiveRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), {
        status: 500,
        code: 'INTERNAL_ERROR',
      }),
    );

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-archive-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'The restaurant could not be archived right now.',
    );

    expect(wrapper.text()).not.toContain('Private database diagnostic');
    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(true);
    expect(wrapper.vm.archiveRequestInProgress).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows a connection-specific archive error for network failures', async () => {
    restaurantMocks.archiveRestaurant.mockRejectedValue(
      Object.assign(new Error('Private network diagnostic'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain('Private network diagnostic');
    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(true);
    expect(wrapper.vm.archiveRequestInProgress).toBe(false);
  });

  it('shows the unavailable state when the restaurant cannot be archived', async () => {
    restaurantMocks.archiveRestaurant.mockRejectedValue(
      Object.assign(new Error('Private database diagnostic'), {
        status: 404,
        code: 'RESTAURANT_NOT_FOUND',
      }),
    );

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(
      wrapper.find('[data-test="restaurant-details-not-found"]').exists(),
    ).toBe(true);

    expect(wrapper.vm.restaurant).toBeNull();
    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it('invalidates the session and redirects to login when archive receives an unauthenticated response', async () => {
    restaurantMocks.archiveRestaurant.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );

    const fullPath = '/restaurants/restaurant-123?tab=details';
    const { wrapper, replace } = createRestaurantDetailsWrapper({
      fullPath,
    });

    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    await wrapper.find('[data-test="confirm-restaurant-archive"]').trigger('click');
    await flushPromises();

    expect(restaurantMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: fullPath,
      },
    });

    expect(
      wrapper.find('[data-test="restaurant-archive-error"]').exists(),
    ).toBe(false);
  });

  it('prevents duplicate archive requests while the first request is pending', async () => {
    let resolveArchive;

    restaurantMocks.archiveRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveArchive = resolve;
      }),
    );

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    const firstArchive = wrapper.vm.archiveCurrentRestaurant();
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.archiveRequestInProgress).toBe(true);

    expect(
      wrapper.find('[data-test="confirm-restaurant-archive"]').element.disabled,
    ).toBe(true);

    await wrapper.vm.archiveCurrentRestaurant();

    expect(restaurantMocks.archiveRestaurant).toHaveBeenCalledOnce();

    resolveArchive({
      data: {
        restaurant: validRestaurant({
          status: 'archived',
        }),
      },
    });

    await firstArchive;
    await flushPromises();

    expect(wrapper.vm.archiveRequestInProgress).toBe(false);
    expect(wrapper.vm.restaurant.status).toBe('archived');

    expect(replace).toHaveBeenCalledWith({
      name: 'restaurants',
      query: {
        archived: 'success',
      },
    });
  });

  it('ignores an archive response when the user navigates to another restaurant', async () => {
    let resolveArchive;

    restaurantMocks.archiveRestaurant.mockReturnValue(
      new Promise((resolve) => {
        resolveArchive = resolve;
      }),
    );

    const { wrapper, replace } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');

    const archivePromise = wrapper.vm.archiveCurrentRestaurant();

    restaurantMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'The Blue Spoon',
        }),
      },
    });

    await wrapper.setProps({
      id: 'restaurant-456',
    });

    await flushPromises();

    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');

    resolveArchive({
      data: {
        restaurant: validRestaurant({
          status: 'archived',
        }),
      },
    });

    await archivePromise;
    await flushPromises();

    expect(wrapper.vm.restaurant.id).toBe('restaurant-456');
    expect(wrapper.vm.restaurant.name).toBe('The Blue Spoon');
    expect(wrapper.vm.restaurant.status).toBe('active');
    expect(replace).not.toHaveBeenCalled();
  });
  it.each([
    { role: 'owner', status: 'active', expected: true },
    { role: 'administrator', status: 'active', expected: true },
    { role: 'staff', status: 'active', expected: false },
    { role: 'owner', status: 'suspended', expected: false },
    { role: 'administrator', status: 'archived', expected: false },
  ])(
    'shows staff management for role $role and status $status only when permitted',
    async ({ role, status, expected }) => {
      restaurantMocks.getRestaurant.mockResolvedValueOnce({
        data: {
          restaurant: validRestaurant({
            membership_role: role,
            status,
          }),
        },
      });

      const { wrapper } = createRestaurantDetailsWrapper();
      await flushPromises();

      expect(wrapper.vm.canManageStaff).toBe(expected);

      expect(
        wrapper.find('[data-test="manage-restaurant-staff"]').exists(),
      ).toBe(expected);
    },
  );
  it('moves focus into the archive dialog and restores it after cancellation', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    const trigger = wrapper.find(
      '[data-test="open-archive-confirmation"]',
    );

    await trigger.trigger('click');
    await flushPromises();

    const cancelButton = wrapper.find(
      '[data-test="cancel-restaurant-archive"]',
    );

    expect(document.activeElement).toBe(cancelButton.element);

    await cancelButton.trigger('click');
    await flushPromises();

    expect(document.activeElement).toBe(trigger.element);
  });

  it('closes the archive dialog on Escape and restores focus', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    const trigger = wrapper.find(
      '[data-test="open-archive-confirmation"]',
    );

    await trigger.trigger('click');
    await flushPromises();

    const dialog = wrapper.find(
      '[data-test="archive-confirmation-dialog"]',
    );

    await dialog.trigger('keydown', {
      key: 'Escape',
    });

    await flushPromises();

    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(false);

    expect(
      wrapper.find('[data-test="archive-confirmation-dialog"]').exists(),
    ).toBe(false);

    expect(document.activeElement).toBe(trigger.element);
    expect(restaurantMocks.archiveRestaurant).not.toHaveBeenCalled();
  });

  it('traps forward and reverse Tab navigation inside the archive dialog', async () => {
    const { wrapper } = createRestaurantDetailsWrapper();
    await flushPromises();

    await wrapper.find('[data-test="open-archive-confirmation"]').trigger('click');
    await flushPromises();

    const dialog = wrapper.find(
      '[data-test="archive-confirmation-dialog"]',
    );

    const cancelButton = wrapper.find(
      '[data-test="cancel-restaurant-archive"]',
    );

    const confirmButton = wrapper.find(
      '[data-test="confirm-restaurant-archive"]',
    );

    confirmButton.element.focus();

    await dialog.trigger('keydown', {
      key: 'Tab',
    });

    expect(document.activeElement).toBe(cancelButton.element);

    cancelButton.element.focus();

    await dialog.trigger('keydown', {
      key: 'Tab',
      shiftKey: true,
    });

    expect(document.activeElement).toBe(confirmButton.element);

    expect(wrapper.vm.isArchiveConfirmationOpen).toBe(true);
    expect(restaurantMocks.archiveRestaurant).not.toHaveBeenCalled();
  });});