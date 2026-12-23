import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import SignUp from '../src/components/SignUp.vue';
import { registerUser } from '../src/services/api.js';

vi.mock('../src/services/api.js', () => ({
  registerUser: vi.fn(),
}));

const VALID_PASSWORD = 'correct horse battery staple 123';

const RouterLinkStub = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>',
};
function mountSignUp() {
  return mount(SignUp, {
    global: {
      stubs: { RouterLink: RouterLinkStub },
    },
  });
}

async function enterValidDetails(wrapper) {
  await wrapper.get('#name').setValue('  Henry Saya  ');
  await wrapper.get('#email').setValue('  HENRY@EXAMPLE.COM  ');
  await wrapper.get('#password').setValue(VALID_PASSWORD);
  await wrapper.get('#confirm-password').setValue(VALID_PASSWORD);
}

async function submitForm(wrapper) {
  await wrapper.get('form').trigger('submit');
  await flushPromises();
}

describe('SignUp registration form', () => {
  beforeEach(() => {
    registerUser.mockReset();
  });

  it('renders all required registration fields', () => {
    const wrapper = mountSignUp();

    expect(wrapper.find('#name').exists()).toBe(true);
    expect(wrapper.find('#email').exists()).toBe(true);
    expect(wrapper.find('#password').exists()).toBe(true);
    expect(wrapper.find('#confirm-password').exists()).toBe(true);
    expect(wrapper.find('button[type="submit"]').exists()).toBe(true);
  });

  it('rejects missing fields without calling the backend', async () => {
    const wrapper = mountSignUp();

    await submitForm(wrapper);

    expect(registerUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Name is required.');
    expect(wrapper.text()).toContain('Email is required.');
    expect(wrapper.text()).toContain('Password is required.');
  });

  it('rejects invalid email addresses', async () => {
    const wrapper = mountSignUp();

    await wrapper.get('#name').setValue('Henry Saya');
    await wrapper.get('#email').setValue('invalid-email');
    await wrapper.get('#password').setValue(VALID_PASSWORD);
    await wrapper.get('#confirm-password').setValue(VALID_PASSWORD);

    await submitForm(wrapper);

    expect(registerUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Please enter a valid email address.');
  });

  it('rejects passwords shorter than the backend minimum', async () => {
    const wrapper = mountSignUp();

    await wrapper.get('#name').setValue('Henry Saya');
    await wrapper.get('#email').setValue('henry@example.com');
    await wrapper.get('#password').setValue('short-password');
    await wrapper.get('#confirm-password').setValue('short-password');

    await submitForm(wrapper);

    expect(registerUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain(
      'Password must contain at least 15 characters.',
    );
  });

  it('rejects password confirmation mismatches', async () => {
    const wrapper = mountSignUp();

    await wrapper.get('#name').setValue('Henry Saya');
    await wrapper.get('#email').setValue('henry@example.com');
    await wrapper.get('#password').setValue(VALID_PASSWORD);
    await wrapper.get('#confirm-password').setValue('a-different-password');

    await submitForm(wrapper);

    expect(registerUser).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Passwords do not match.');
  });

  it('shows password confirmation feedback', async () => {
    const wrapper = mountSignUp();

    await wrapper.get('#password').setValue(VALID_PASSWORD);
    await wrapper.get('#confirm-password').setValue(VALID_PASSWORD);

    expect(wrapper.text()).toContain('Passwords match');

    await wrapper.get('#confirm-password').setValue('different-value');

    expect(wrapper.text()).toContain('Passwords do not match');
  });

  it('submits only the backend registration fields', async () => {
    registerUser.mockResolvedValue({
      data: {
        id: 'generated-user-id',
        name: 'Henry Saya',
        email: 'henry@example.com',
        created_at: '2026-12-22T12:00:00.000Z',
      },
    });

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);
    await submitForm(wrapper);

    expect(registerUser).toHaveBeenCalledOnce();

    expect(registerUser).toHaveBeenCalledWith({
      name: 'Henry Saya',
      email: 'HENRY@EXAMPLE.COM',
      password: VALID_PASSWORD,
    });

    expect(wrapper.text()).toContain('Account created successfully!');
    expect(wrapper.find('#password').element.value).toBe('');
    expect(wrapper.find('#confirm-password').element.value).toBe('');
    expect(wrapper.find('#name').element.value).toBe('');
    expect(wrapper.find('#email').element.value).toBe('');
  });

  it('displays duplicate email errors returned by the backend', async () => {
    registerUser.mockRejectedValue({
      code: 'EMAIL_ALREADY_EXISTS',
      message: 'An account with this email address already exists.',
    });

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);
    await submitForm(wrapper);

    expect(wrapper.text()).toContain(
      'An account with this email already exists. Try signing in.',
    );

    expect(wrapper.find('.success-message').exists()).toBe(false);
  });

  it('displays backend validation errors', async () => {
    registerUser.mockRejectedValue({
      code: 'VALIDATION_ERROR',
      status: 400,
      message: 'The registration details are invalid.',
    });

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);
    await submitForm(wrapper);

    expect(wrapper.text()).toContain(
      'The registration details are invalid.',
    );
  });

  it('displays network failure feedback', async () => {
    registerUser.mockRejectedValue({
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Check your connection and try again.',
    });

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);
    await submitForm(wrapper);

    expect(wrapper.text()).toContain('Unable to reach the server.');
  });

  it('disables the submit button while registration is pending', async () => {
    let resolveRequest;

    registerUser.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);

    await wrapper.get('form').trigger('submit');

    expect(wrapper.get('button[type="submit"]').element.disabled).toBe(true);
    expect(wrapper.text()).toContain('Creating account...');

    resolveRequest({
      data: {
        id: 'generated-user-id',
      },
    });

    await flushPromises();

    expect(wrapper.get('button[type="submit"]').element.disabled).toBe(false);
  });

  it('prevents repeated submissions while a request is pending', async () => {
    let resolveRequest;

    registerUser.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const wrapper = mountSignUp();

    await enterValidDetails(wrapper);

    await wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');

    expect(registerUser).toHaveBeenCalledOnce();

    resolveRequest({
      data: {
        id: 'generated-user-id',
      },
    });

    await flushPromises();
  });

  it('does not expose passwords in visible debug content', () => {
    const wrapper = mountSignUp();

    expect(wrapper.text()).not.toContain(VALID_PASSWORD);
    expect(wrapper.find('.preview-container').exists()).toBe(false);
  });
});
describe('SignUp navigation', () => {
  it('links existing users to the login page', () => {
    const wrapper = mountSignUp();

    const loginLink = wrapper.get('a[href="/login"]');

    expect(loginLink.text()).toBe('Sign In');
  });
});