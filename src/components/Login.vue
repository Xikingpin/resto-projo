<template>
  <main class="login-page">
    <section
      class="login-container"
      aria-labelledby="login-title"
    >
      <img
        class="logo"
        src="../assets/logo.png"
        alt="Resto Pro logo"
      >

      <h1 id="login-title">
        Sign In
      </h1>

      <p class="login-intro">
        Welcome back. Sign in to your Resto Pro account.
      </p>

      <div
        v-if="errors.length"
        class="error-container"
        role="alert"
        aria-live="assertive"
      >
        <p
          v-for="(error, index) in errors"
          :key="index"
        >
          {{ error }}
        </p>
      </div>

      <p
        v-if="successMessage"
        class="success-message"
        role="status"
        aria-live="polite"
      >
        {{ successMessage }}
      </p>

      <form
        v-if="!hasSignedIn"
        novalidate
        :aria-busy="isSubmitting"
        @submit.prevent="submitLogin"
      >
        <div class="form-group">
          <label for="email">Email</label>

          <input
            id="email"
            v-model="email"
            type="email"
            placeholder="Enter your Email"
            autocomplete="username"
            required
            :disabled="isSubmitting"
          >
        </div>

        <div class="form-group">
          <label for="password">Password</label>

          <input
            id="password"
            v-model="password"
            type="password"
            placeholder="Enter your Password"
            autocomplete="current-password"
            required
            :disabled="isSubmitting"
          >
        </div>

        <button
          type="submit"
          :disabled="isSubmitting"
        >
          {{ isSubmitting ? 'Signing in...' : 'Sign In' }}
        </button>
      </form>

      <div
        v-if="hasSignedIn"
        class="success-actions"
      >
        <RouterLink
          to="/dashboard"
          class="continue-link"
        >
          Continue to dashboard
        </RouterLink>
      </div>

      <p
        v-if="!hasSignedIn"
        class="auth-switch"
      >
        Don't have an account?
        <RouterLink to="/signup">
          Create an account
        </RouterLink>
      </p>
    </section>
  </main>
</template>

<script>
import { RouterLink } from 'vue-router';
import { loginUser } from '../services/api.js';

export default {
  name: 'LoginPage',

  components: {
    RouterLink,
  },

  data() {
    return {
      email: '',
      password: '',
      errors: [],
      successMessage: '',
      isSubmitting: false,
      hasSignedIn: false,
    };
  },

  methods: {
    validateForm() {
      const errors = [];

      const normalizedEmail = this.email.replace(/^ +| +$/g, '');

      if (!normalizedEmail) {
        errors.push('Email is required.');
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        errors.push('Please enter a valid email address.');
      }

      // Login accepts existing passwords shorter than the
      // registration minimum. Do not trim or normalize passwords.
      const passwordLength = Array.from(this.password).length;

      if (this.password.length === 0) {
        errors.push('Password is required.');
      } else if (passwordLength > 128) {
        errors.push('Password must not exceed 128 characters.');
      }

      if (
        this.password.length > 0 &&
        new TextEncoder().encode(this.password).length > 512
      ) {
        errors.push('Password must not exceed 512 UTF-8 bytes.');
      }

      this.errors = errors;

      return errors.length === 0;
    },

    getLoginErrorMessage(error) {
      switch (error?.code) {
        case 'INVALID_CREDENTIALS':
          return 'Email or password is incorrect.';

        case 'VALIDATION_ERROR':
          return 'Enter a valid email address and password.';

        case 'PAYLOAD_TOO_LARGE':
          return 'The login request is too large. Please review your entries.';

        case 'NETWORK_ERROR':
          return error.message;

        case 'INTERNAL_SERVER_ERROR':
          return 'We could not sign you in right now. Please try again later.';

        case 'INVALID_RESPONSE':
          return 'The server returned an unexpected response. Please try again.';

        default:
          if (error?.status === 401) {
            return 'Email or password is incorrect.';
          }

          if (error?.status >= 500) {
            return 'We could not sign you in right now. Please try again later.';
          }

          return error?.message ||
            'Something went wrong. Please try again.';
      }
    },

    async submitLogin() {
      // Prevent concurrent requests and submissions after success.
      if (this.isSubmitting || this.hasSignedIn) {
        return;
      }

      this.errors = [];
      this.successMessage = '';

      if (!this.validateForm()) {
        return;
      }

      this.isSubmitting = true;

      try {
        const result = await loginUser({
          email: this.email.replace(/^ +| +$/g, ''),
          password: this.password,
        });

        const user = result?.data?.user;
        const csrfToken = result?.data?.csrf_token;

        if (
          !user?.id ||
          typeof user.name !== 'string' ||
          typeof user.email !== 'string' ||
          typeof csrfToken !== 'string' ||
          !/^[a-f0-9]{64}$/i.test(csrfToken)
        ) {
          throw new Error(
            'The server returned an incomplete login response. Please try again.',
          );
        }

        // The HttpOnly session cookie is managed by the browser.
        // The CSRF token is checked but deliberately not persisted.
        this.password = '';
        this.hasSignedIn = true;
        this.successMessage = `Welcome back, ${user.name}. You are signed in.`;
      } catch (error) {
        this.errors = [
          this.getLoginErrorMessage(error),
        ];
      } finally {
        this.isSubmitting = false;
      }
    },
  },
};
</script>

<style scoped>
.login-page {
    min-height: 100vh;
    box-sizing: border-box;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 32px 16px;
    background-color: #f8fafc;
}

.login-container {
    width: 100%;
    max-width: 400px;
    box-sizing: border-box;
    padding: 24px;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    background-color: #ffffff;
    box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.08);
}

.logo {
    display: block;
    width: 100%;
    height: 100px;
    object-fit: contain;
}

.login-container h1 {
    margin: 8px 0;
    color: #1f2937;
    text-align: center;
}

.login-intro {
    margin: 0 0 22px;
    color: #6b7280;
    font-size: 14px;
    text-align: center;
}

label {
    display: block;
    margin-bottom: 6px;
    color: #374151;
    font-size: 14px;
    font-weight: 600;
}

.form-group {
    margin-bottom: 16px;
}

.form-group input {
    width: 100%;
    box-sizing: border-box;
    padding: 11px;
    border: 1px solid #d1d5db;
    border-radius: 5px;
    font: inherit;
}

.form-group input:focus {
    border-color: #1d4ed8;
    outline: 2px solid rgba(29, 78, 216, 0.15);
}

.form-group input:disabled {
    background-color: #f5f5f5;
    cursor: not-allowed;
}

button {
    width: 100%;
    padding: 11px;
    border: none;
    border-radius: 5px;
    background-color: #1d4ed8;
    color: #ffffff;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.2s;
}

button:hover:not(:disabled) {
    background-color: #1e40af;
}

button:disabled {
    opacity: 0.65;
    cursor: not-allowed;
}

.error-container {
    margin-bottom: 16px;
    padding: 10px;
    border-radius: 5px;
    background-color: #ffe6e6;
    color: #cc0000;
    text-align: left;
}

.error-container p {
    margin: 5px 0;
    font-size: 14px;
}

.success-message {
    margin: 16px 0;
    padding: 12px;
    border-radius: 5px;
    background-color: #e1f7e7;
    color: #18743a;
    font-size: 14px;
    text-align: center;
}

.auth-switch {
    margin: 20px 0 0;
    color: #4b5563;
    font-size: 14px;
    text-align: center;
}

.auth-switch a,
.continue-link {
    color: #1d4ed8;
    font-weight: 600;
    text-decoration: none;
}

.auth-switch a:hover,
.continue-link:hover {
    text-decoration: underline;
}

.success-actions {
    margin-top: 20px;
    text-align: center;
}

.continue-link {
    display: inline-block;
    padding: 11px 18px;
    border-radius: 5px;
    background-color: #1d4ed8;
    color: #ffffff;
}

.continue-link:hover {
    background-color: #1e40af;
    text-decoration: none;
}

@media (max-width: 480px) {
    .login-container {
        padding: 20px;
    }
}
</style>