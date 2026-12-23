import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import Login from '../src/components/Login.vue';
import { loginUser } from '../src/services/api.js';

vi.mock('../src/services/api.js', () => ({
  getCurrentSession: vi.fn(),
  loginUser: vi.fn(),
  logoutUser: vi.fn(),
}));

const VALID_CSRF_TOKEN = 'a'.repeat(64);

const successfulLogin = () => ({
  data: {
    user: {
      id: 'generated-user-id',
      name: 'Henry Saya',
      email: 'henry@example.com',
    },
    csrf_token: VALID_CSRF_TOKEN,
  },
});

const RouterLinkStub = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>',
};

function mountLogin({
  query = {},
  replace = vi.fn().mockResolvedValue(),
  resolve = (path) => ({
    matched: [{ meta: {} }],
    fullPath: path,
  }),
} = {}) {
  return mount(Login, {
    global: {
      mocks: {
        $route: {
          query,
          fullPath: '/login',
        },
        $router: {
          replace,
          resolve,
        },
      },
      stubs: {
        RouterLink: RouterLinkStub,
      },
    },
  });
}

async function enterValidCredentials(
  wrapper,
  email = 'henry@example.com',
  password = 'existing-short-password',
) {
  await wrapper.get('#email').setValue(email);
  await wrapper.get('#password').setValue(password);
}
async function submitLogin(wrapper) {
  await wrapper.get('form').trigger('submit');
  await flushPromises();
}

describe('Login component', () => {
  beforeEach(() => {
    loginUser.mockReset();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders email and password fields', () => {
    const wrapper = mountLogin();

    expect(wrapper.find('#email').exists()).toBe(true);
    expect(wrapper.find('#password').exists()).toBe(true);
    expect(wrapper.find('button[type="submit"]').exists()).toBe(true);
  });

  it('provides navigation to registration', () => {
    const wrapper = mountLogin();

    const registrationLink = wrapper.get('a[href="/signup"]');

    expect(registrationLink.text()).toBe('Create an account');
  });

  it('rejects missing email and password without calling the API', async () => {
    const wrapper = mountLogin();

    await submitLogin(wrapper);

    expect(loginUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Email is required.');
    expect(wrapper.text()).toContain('Password is required.');
  });

  it('rejects malformed email addresses', async () => {
    const wrapper = mountLogin();

    await enterValidCredentials(
      wrapper,
      'not-a-valid-email',
      'short-password',
    );

    await submitLogin(wrapper);

    expect(loginUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Please enter a valid email address.');
  });

  it('allows existing accounts to sign in with passwords shorter than registration minimum', async () => {
    loginUser.mockResolvedValue(successfulLogin());

    const wrapper = mountLogin();

    await enterValidCredentials(
      wrapper,
      'henry@example.com',
      'old-pass',
    );

    await submitLogin(wrapper);

    expect(loginUser).toHaveBeenCalledOnce();
    expect(loginUser).toHaveBeenCalledWith({
      email: 'henry@example.com',
      password: 'old-pass',
    });

    expect(wrapper.text()).toContain('Welcome back, Henry Saya.');
  });

  it('rejects passwords exceeding 128 Unicode characters', async () => {
    const wrapper = mountLogin();

    await enterValidCredentials(
      wrapper,
      'henry@example.com',
      'a'.repeat(129),
    );

    await submitLogin(wrapper);

    expect(loginUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain(
      'Password must not exceed 128 characters.',
    );
  });

  it('normalizes email whitespace but never modifies the password', async () => {
    loginUser.mockResolvedValue(successfulLogin());

    const wrapper = mountLogin();
    const password = '  existing password  ';

    await enterValidCredentials(
      wrapper,
      '  HENRY@EXAMPLE.COM  ',
      password,
    );

    await submitLogin(wrapper);

    expect(loginUser).toHaveBeenCalledWith({
      email: 'HENRY@EXAMPLE.COM',
      password,
    });
  });

  it('shows authentication success and clears the password', async () => {
    loginUser.mockResolvedValue(successfulLogin());

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain(
      'Welcome back, Henry Saya. You are signed in.',
    );

    expect(wrapper.find('#password').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('existing-short-password');

    expect(wrapper.get('a[href="/dashboard"]').text()).toBe(
      'Continue to dashboard',
    );

    expect(wrapper.find('.success-message').exists()).toBe(true);
  });

  it('shows a safe message for invalid credentials', async () => {
    loginUser.mockRejectedValue({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    });

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain(
      'Email or password is incorrect.',
    );

    expect(wrapper.text()).not.toContain('No account exists');
    expect(wrapper.text()).not.toContain('Password was incorrect');
    expect(wrapper.find('form').exists()).toBe(true);
  });

  it('handles backend validation errors', async () => {
    loginUser.mockRejectedValue({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'The submitted login details are invalid.',
    });

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain(
      'Enter a valid email address and password.',
    );
  });

  it('handles internal server failures safely', async () => {
    loginUser.mockRejectedValue({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    });

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain(
      'We could not sign you in right now. Please try again later.',
    );
  });

  it('handles network failures', async () => {
    loginUser.mockRejectedValue({
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Check your connection and try again.',
    });

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain('Unable to reach the server.');
  });

  it('shows loading feedback and disables fields while signing in', async () => {
    let resolveRequest;

    loginUser.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await wrapper.get('form').trigger('submit');

    expect(wrapper.get('button[type="submit"]').element.disabled).toBe(true);
    expect(wrapper.text()).toContain('Signing in...');
    expect(wrapper.get('#email').element.disabled).toBe(true);
    expect(wrapper.get('#password').element.disabled).toBe(true);

    resolveRequest(successfulLogin());

    await flushPromises();

    expect(wrapper.text()).toContain('Welcome back, Henry Saya.');
  });

  it('prevents repeated submissions while authentication is pending', async () => {
    let resolveRequest;

    loginUser.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);

    await wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');

    expect(loginUser).toHaveBeenCalledOnce();

    resolveRequest(successfulLogin());
    await flushPromises();
  });

  it('does not log or persist the submitted password', async () => {
    loginUser.mockResolvedValue(successfulLogin());

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const wrapper = mountLogin();

    await enterValidCredentials(
      wrapper,
      'henry@example.com',
      'sensitive-existing-password',
    );

    await submitLogin(wrapper);

    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(wrapper.text()).not.toContain('sensitive-existing-password');
  });

  it('rejects an incomplete login response', async () => {
    loginUser.mockResolvedValue({
      data: {
        user: {
          id: 'generated-user-id',
          name: 'Henry Saya',
          email: 'henry@example.com',
        },
      },
    });

    const wrapper = mountLogin();

    await enterValidCredentials(wrapper);
    await submitLogin(wrapper);

    expect(wrapper.text()).toContain(
      'The server returned an incomplete login response.',
    );

    expect(wrapper.find('form').exists()).toBe(true);
  });
});