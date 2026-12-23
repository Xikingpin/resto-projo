<template>
  <div class="signup-container">
    <img
      class="logo"
      src="../assets/logo.png"
      alt="Resto Pro logo"
    >

    <h1>Sign Up</h1>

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
      novalidate
      :aria-busy="isSubmitting"
      @submit.prevent="registerUser"
    >
      <div class="form-group">
        <label for="name">Name</label>

        <input
          id="name"
          v-model="name"
          type="text"
          placeholder="Enter your Name"
          autocomplete="name"
          required
          :disabled="isSubmitting"
        >
      </div>

      <div class="form-group">
        <label for="email">Email</label>

        <input
          id="email"
          v-model="email"
          type="email"
          placeholder="Enter your Email"
          autocomplete="email"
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
          autocomplete="new-password"
          required
          :disabled="isSubmitting"
        >

        <small class="field-hint">
          Use 15â€“128 characters. Spaces and Unicode characters are allowed.
        </small>
      </div>

      <div class="form-group">
        <label for="confirm-password">Confirm Password</label>

        <input
          id="confirm-password"
          v-model="confirmPassword"
          type="password"
          placeholder="Confirm your Password"
          autocomplete="new-password"
          required
          :disabled="isSubmitting"
        >

        <p
          v-if="confirmPassword.length > 0 && passwordsMatch"
          class="match-message"
        >
          Passwords match
        </p>

        <p
          v-else-if="confirmPassword.length > 0"
          class="error-message"
        >
          Passwords do not match
        </p>
      </div>

      <button
        type="submit"
        :disabled="isSubmitting"
      >
        {{ isSubmitting ? 'Creating account...' : 'Create Account' }}
      </button>
    </form>

    <p>
      Already have an account?
      <RouterLink to="/login">Sign In</RouterLink>
    </p>
  </div>
</template>

<script>
import { RouterLink } from 'vue-router';
import { registerUser } from '../services/api.js';

export default {
  name: 'SignUp',

  components: {
    RouterLink,
  },

  data() {
    return {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
      errors: [],
      successMessage: '',
      isSubmitting: false,
    };
  },

  computed: {
    passwordsMatch() {
      return this.password === this.confirmPassword;
    },
  },

  methods: {
    validateForm() {
      const errors = [];

      const normalizedName = this.name.trim();
      const normalizedEmail = this.email.replace(/^ +| +$/g, '');

      if (!normalizedName) {
        errors.push('Name is required.');
      } else if (normalizedName.length > 120) {
        errors.push('Name must not exceed 120 characters.');
      }

      if (!normalizedEmail) {
        errors.push('Email is required.');
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        errors.push('Please enter a valid email address.');
      }

      // Do not trim or normalize passwords.
      const passwordLength = Array.from(this.password).length;

      if (this.password.length === 0) {
        errors.push('Password is required.');
      } else if (passwordLength < 15) {
        errors.push('Password must contain at least 15 characters.');
      } else if (passwordLength > 128) {
        errors.push('Password must not exceed 128 characters.');
      }

      if (
        this.password.length > 0 &&
        new TextEncoder().encode(this.password).length > 512
      ) {
        errors.push('Password must not exceed 512 UTF-8 bytes.');
      }

      if (this.confirmPassword.length === 0) {
        errors.push('Please confirm your password.');
      } else if (!this.passwordsMatch) {
        errors.push('Passwords do not match.');
      }

      this.errors = errors;

      return errors.length === 0;
    },

    clearForm() {
      this.name = '';
      this.email = '';
      this.password = '';
      this.confirmPassword = '';
    },

    getRegistrationErrorMessage(error) {
      switch (error?.code) {
        case 'EMAIL_ALREADY_EXISTS':
          return 'An account with this email already exists. Try signing in.';

        case 'VALIDATION_ERROR':
          return 'The registration details are invalid. Check your name, email and password requirements.';

        case 'PAYLOAD_TOO_LARGE':
          return 'Your registration request is too large. Please review your entries.';

        case 'NETWORK_ERROR':
          return error.message;

        case 'INTERNAL_SERVER_ERROR':
          return 'The server could not create your account. Please try again later.';

        default:
          return error?.message ||
            'Something went wrong. Please try again.';
      }
    },

    async registerUser() {
      // Prevent repeated submissions while a request is pending.
      if (this.isSubmitting) {
        return;
      }

      this.errors = [];
      this.successMessage = '';

      if (!this.validateForm()) {
        return;
      }

      this.isSubmitting = true;

      try {
        // Only send the three fields defined by the backend contract.
        const result = await registerUser({
          name: this.name.trim(),
          email: this.email.replace(/^ +| +$/g, ''),
          password: this.password,
        });

        if (!result?.data?.id) {
          throw new Error('The server returned an incomplete registration response.');
        }

        this.clearForm();

        this.successMessage =
          'Account created successfully! You can now sign in.';
      } catch (error) {
        this.errors = [
          this.getRegistrationErrorMessage(error),
        ];
      } finally {
        this.isSubmitting = false;
      }
    },
  },
};
</script>

<style scoped>
.signup-container {
    max-width: 400px;
    margin: 50px auto;
    padding: 20px;
    border: 1px solid #ccc;
    border-radius: 5px;
    box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.1);
    background-color: #fff;
    min-height: 100vh;
    box-sizing: border-box;
}

.logo {
    width: 100%;
    height: 100px;
    object-fit: contain;
}

label {
    display: block;
    margin-bottom: 5px;
}

.form-group {
    margin-bottom: 10px;
}

.form-group input {
    width: 100%;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 5px;
    box-sizing: border-box;
}

.field-hint {
    display: block;
    margin-top: 5px;
    color: #666;
    font-size: 12px;
}

button {
    width: 100%;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 5px;
    cursor: pointer;
}

button:disabled {
    opacity: 0.65;
    cursor: not-allowed;
}

input:disabled {
    background-color: #f5f5f5;
    cursor: not-allowed;
}

.error-container {
    background-color: #ffe6e6;
    color: #cc0000;
    padding: 10px;
    margin-bottom: 15px;
    border-radius: 5px;
    text-align: left;
}

.error-container p {
    margin: 5px 0;
}

.error-message {
    color: #cc0000;
    font-size: 13px;
    margin-top: 5px;
}

.match-message {
    color: #18743a;
    font-size: 13px;
    margin-top: 5px;
}

.success-message {
    background-color: #e1f7e7;
    color: #18743a;
    padding: 12px;
    border-radius: 5px;
    margin-bottom: 15px;
}
</style>