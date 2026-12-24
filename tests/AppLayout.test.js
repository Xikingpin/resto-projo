import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';

const authMock = vi.hoisted(() => ({
  state: null,
  logout: vi.fn(),
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: authMock,
}));

import AppLayout from '../src/layouts/AppLayout.vue';

const RouterLinkStub = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>',
};

const RouterViewStub = {
  template: '<div data-test="router-view" />',
};

function mountLayout(replace = vi.fn().mockResolvedValue()) {
  return mount(AppLayout, {
    global: {
      mocks: {
        $router: {
          replace,
        },
      },
      stubs: {
        RouterLink: RouterLinkStub,
        RouterView: RouterViewStub,
      },
    },
  });
}

describe('AppLayout authentication controls', () => {
  beforeEach(() => {
    authMock.state = reactive({
      user: {
        id: 'user-123',
        name: 'Henry Saya',
        email: 'henry@example.com',
      },
      isLoggingOut: false,
      error: null,
    });

    authMock.logout.mockReset();
  });

  it('links primary navigation to dashboard and the personal profile', () => {
    const wrapper = mountLayout();
    const navigation = wrapper.get('nav[aria-label="Primary navigation"]');

    expect(navigation.find('a[href="/dashboard"]').text().trim()).toBe('Dashboard');
    expect(navigation.find('a[href="/profile"]').text().trim()).toBe('Profile');
    expect(navigation.find('a[href="/restaurants"]').text().trim()).toBe('Restaurants');
    expect(navigation.find('a[href="/users"]').exists()).toBe(false);
  });
  it('displays the authenticated user name', () => {
    const wrapper = mountLayout();

    expect(
      wrapper.get('[data-test="current-user"]').text(),
    ).toBe('Henry Saya');
  });

  it('logs out and redirects to the login page after success', async () => {
    const replace = vi.fn().mockResolvedValue();

    authMock.logout.mockResolvedValue(true);

    const wrapper = mountLayout(replace);

    await wrapper.get('[data-test="logout"]').trigger('click');
    await flushPromises();

    expect(authMock.logout).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        loggedOut: '1',
      },
    });
  });

  it('preserves the current page and displays an error when logout fails', async () => {
    const replace = vi.fn().mockResolvedValue();

    authMock.state.error =
      'We could not complete sign out. Your session may still be active. Please try again.';

    authMock.logout.mockRejectedValue(
      new Error('Network unavailable.'),
    );

    const wrapper = mountLayout(replace);

    await wrapper.get('[data-test="logout"]').trigger('click');
    await flushPromises();

    expect(replace).not.toHaveBeenCalled();

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Your session may still be active.',
    );

    expect(
      wrapper.get('[data-test="current-user"]').text(),
    ).toBe('Henry Saya');
  });

  it('disables the logout button while logout is in progress', async () => {
    let finishLogout;

    authMock.logout.mockImplementation(() => {
      authMock.state.isLoggingOut = true;

      return new Promise((resolve) => {
        finishLogout = resolve;
      });
    });

    const wrapper = mountLayout();
    const button = wrapper.get('[data-test="logout"]');

    const clickPromise = button.trigger('click');

    await nextTick();

    expect(button.element.disabled).toBe(true);
    expect(button.text()).toContain('Signing out');

    finishLogout(true);

    await clickPromise;
    await flushPromises();
  });
});
