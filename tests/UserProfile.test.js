import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const profileMocks = vi.hoisted(() => ({
  getCurrentUserProfile: vi.fn(),
  invalidateSession: vi.fn(),
}));

vi.mock('../src/services/api.js', () => ({
  getCurrentUserProfile: profileMocks.getCurrentUserProfile,
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: {
    invalidateSession: profileMocks.invalidateSession,
  },
}));

import UserProfile from '../src/components/UserProfile.vue';

const validUser = (overrides = {}) => ({
  id: 'user-123',
  name: 'Test User',
  email: 'test@example.com',
  created_at: null,
  updated_at: null,
  ...overrides,
});

function mountProfile() {
  const replace = vi.fn().mockResolvedValue();

  const wrapper = mount(UserProfile, {
    global: {
      mocks: {
        $router: {
          replace,
        },
      },
    },
  });

  return { wrapper, replace };
}

describe('UserProfile', () => {
  let mountedWrappers = [];

  beforeEach(() => {
    profileMocks.getCurrentUserProfile.mockReset();
    profileMocks.invalidateSession.mockReset();
    mountedWrappers = [];
  });

  afterEach(() => {
    mountedWrappers.forEach((wrapper) => wrapper.unmount());
  });

  function createProfileWrapper() {
    const result = mountProfile();
    mountedWrappers.push(result.wrapper);
    return result;
  }

  it('shows loading while the profile request is pending and prevents duplicate requests', async () => {
    let resolveRequest;

    profileMocks.getCurrentUserProfile.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const { wrapper } = createProfileWrapper();

    expect(wrapper.find('[data-test="profile-loading"]').exists()).toBe(true);
    expect(profileMocks.getCurrentUserProfile).toHaveBeenCalledTimes(1);

    await wrapper.vm.loadProfile();

    expect(profileMocks.getCurrentUserProfile).toHaveBeenCalledTimes(1);

    resolveRequest({
      data: {
        user: validUser(),
      },
    });

    await flushPromises();

    expect(wrapper.find('[data-test="profile-success"]').exists()).toBe(true);
  });

  it('renders the authenticated profile using only explicitly approved fields', async () => {
    profileMocks.getCurrentUserProfile.mockResolvedValue({
      data: {
        user: validUser({
          password: 'PRIVATE_PASSWORD_VALUE',
          password_hash: 'PRIVATE_HASH_VALUE',
          role: 'restaurant_admin',
          internal_notes: 'PRIVATE_INTERNAL_VALUE',
        }),
      },
    });

    const { wrapper } = createProfileWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="profile-success"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="profile-id"]').text()).toBe('user-123');
    expect(wrapper.find('[data-test="profile-name"]').text()).toBe('Test User');
    expect(wrapper.find('[data-test="profile-email"]').text()).toBe('test@example.com');

    expect(wrapper.vm.profile).toEqual({
      id: 'user-123',
      name: 'Test User',
      email: 'test@example.com',
      created_at: null,
      updated_at: null,
    });

    const renderedText = wrapper.text();

    expect(renderedText).not.toContain('PRIVATE_PASSWORD_VALUE');
    expect(renderedText).not.toContain('PRIVATE_HASH_VALUE');
    expect(renderedText).not.toContain('PRIVATE_INTERNAL_VALUE');

    expect(wrapper.find('[data-test="profile-created"]').text()).toBe('Not available');
    expect(wrapper.find('[data-test="profile-updated"]').text()).toBe('Not available');
  });

  it('shows an empty state when the API has no valid profile to display', async () => {
    profileMocks.getCurrentUserProfile.mockResolvedValue({
      data: {
        user: null,
      },
    });

    const { wrapper } = createProfileWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="profile-empty"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="profile-success"]').exists()).toBe(false);
  });

  it('shows a safe error and successfully retries a failed profile request', async () => {
    profileMocks.getCurrentUserProfile
      .mockRejectedValueOnce(
        Object.assign(new Error('Private database diagnostic'), {
          status: 500,
          code: 'INTERNAL_ERROR',
        }),
      )
      .mockResolvedValueOnce({
        data: {
          user: validUser(),
        },
      });

    const { wrapper } = createProfileWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="profile-error"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("We couldn't load your profile");
    expect(wrapper.text()).not.toContain('Private database diagnostic');

    await wrapper.find('[data-test="profile-error"] button').trigger('click');
    await flushPromises();

    expect(profileMocks.getCurrentUserProfile).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-test="profile-success"]').exists()).toBe(true);
  });

  it('shows a connection-specific message for network errors', async () => {
    profileMocks.getCurrentUserProfile.mockRejectedValue(
      Object.assign(new Error('Network unavailable'), {
        code: 'NETWORK_ERROR',
      }),
    );

    const { wrapper } = createProfileWrapper();
    await flushPromises();

    expect(wrapper.find('[data-test="profile-error"]').exists()).toBe(true);
    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );
    expect(wrapper.text()).not.toContain('Network unavailable');
  });

  it('invalidates authentication and redirects to login when the session has expired', async () => {
    profileMocks.getCurrentUserProfile.mockRejectedValue(
      Object.assign(new Error('Unauthenticated'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );

    const { wrapper, replace } = createProfileWrapper();
    await flushPromises();

    expect(profileMocks.invalidateSession).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: '/profile',
      },
    });

    expect(wrapper.find('[data-test="profile-success"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="profile-error"]').exists()).toBe(false);
  });
});