<template>
  <section
    class="profile-page"
    aria-labelledby="profile-title"
  >
    <header class="profile-heading">
      <div>
        <p class="eyebrow">
          ACCOUNT
        </p>
        <h1 id="profile-title">
          Your profile
        </h1>
        <p class="profile-description">
          View the personal information associated with your Resto Pro account.
        </p>
      </div>
    </header>

    <section
      v-if="status === 'loading'"
      class="profile-state"
      role="status"
      aria-live="polite"
      data-test="profile-loading"
    >
      <span
        class="loading-indicator"
        aria-hidden="true"
      />
      <p>Loading your profile...</p>
    </section>

    <section
      v-else-if="status === 'empty'"
      class="profile-state"
      role="status"
      data-test="profile-empty"
    >
      <h2>Profile information unavailable</h2>
      <p>
        There is currently no profile information to display for this account.
      </p>
      <button
        class="profile-button"
        type="button"
        :disabled="status === 'loading'"
        @click="loadProfile"
      >
        Try again
      </button>
    </section>

    <section
      v-else-if="status === 'error'"
      class="profile-state error-state"
      role="alert"
      data-test="profile-error"
    >
      <h2>We couldn't load your profile</h2>
      <p>{{ errorMessage }}</p>
      <button
        class="profile-button"
        type="button"
        :disabled="status === 'loading'"
        @click="loadProfile"
      >
        Try again
      </button>
    </section>

    <section
      v-else-if="status === 'success'"
      class="profile-card"
      aria-labelledby="profile-card-title"
      data-test="profile-success"
    >
      <div class="profile-card-heading">
        <div
          class="profile-avatar"
          aria-hidden="true"
        >
          {{ profileInitial }}
        </div>

        <div>
          <h2 id="profile-card-title">
            {{ profile.name }}
          </h2>
          <p>{{ profile.email }}</p>
        </div>
      </div>

      <div class="profile-details">
        <h3>Account information</h3>

        <dl>
          <div class="profile-detail">
            <dt>Account ID</dt>
            <dd data-test="profile-id">
              {{ profile.id }}
            </dd>
          </div>

          <div class="profile-detail">
            <dt>Full name</dt>
            <dd data-test="profile-name">
              {{ profile.name }}
            </dd>
          </div>

          <div class="profile-detail">
            <dt>Email address</dt>
            <dd data-test="profile-email">
              {{ profile.email }}
            </dd>
          </div>

          <div class="profile-detail">
            <dt>Account created</dt>
            <dd data-test="profile-created">
              {{ formatDate(profile.created_at) }}
            </dd>
          </div>

          <div class="profile-detail">
            <dt>Last updated</dt>
            <dd data-test="profile-updated">
              {{ formatDate(profile.updated_at) }}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  </section>
</template>

<script>
import { getCurrentUserProfile } from '../services/api.js';
import { authStore } from '../stores/auth.js';

export default {
  name: 'UserProfile',

  data() {
    return {
      status: 'loading',
      profile: null,
      profileRequestInProgress: false,
      errorMessage: null,
    };
  },

  computed: {
    profileInitial() {
      return this.profile?.name?.trim().charAt(0).toUpperCase() || '?';
    },
  },

  mounted() {
    this.loadProfile();
  },

  methods: {
    async loadProfile() {
      if (this.status === 'loading' && this.profileRequestInProgress) {
        return;
      }

      this.profileRequestInProgress = true;
      this.status = 'loading';
      this.errorMessage = null;

      try {
        const result = await getCurrentUserProfile();
        const user = result?.data?.user;

        if (
          user === null ||
          typeof user !== 'object' ||
          Array.isArray(user) ||
          typeof user.id !== 'string' ||
          typeof user.name !== 'string' ||
          typeof user.email !== 'string' ||
          !user.id.trim() ||
          !user.name.trim() ||
          !user.email.trim()
        ) {
          this.profile = null;
          this.status = 'empty';
          return;
        }

        // Keep an explicit allowlist of fields approved by the backend.
        this.profile = {
          id: user.id,
          name: user.name,
          email: user.email,
          created_at: user.created_at ?? null,
          updated_at: user.updated_at ?? null,
        };

        this.status = 'success';
      } catch (error) {
        if (
          error?.status === 401 ||
          error?.code === 'UNAUTHENTICATED'
        ) {
          authStore.invalidateSession();

          try {
            await this.$router.replace({
              name: 'login',
              query: {
                redirect: '/profile',
              },
            });
          } catch {
            // Protected-route navigation also enforces authentication.
          }

          return;
        }

        this.status = 'error';

        this.errorMessage = error?.code === 'NETWORK_ERROR'
          ? 'Unable to reach the server. Check your connection and try again.'
          : 'Your profile could not be retrieved right now. Please try again.';
      } finally {
        this.profileRequestInProgress = false;
      }
    },

    formatDate(value) {
      if (!value) {
        return 'Not available';
      }

      const date = new Date(value);

      if (Number.isNaN(date.getTime())) {
        return 'Not available';
      }

      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    },
  },
};
</script>

<style scoped>
.profile-page {
  width: 100%;
  max-width: 850px;
  margin: 0 auto;
  color: #263238;
}

.profile-heading {
  margin-bottom: 28px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1.2px;
}

.profile-heading h1 {
  margin: 0;
  color: #1f2937;
  font-size: 28px;
}

.profile-description {
  margin-top: 9px;
  color: #64748b;
  line-height: 1.6;
}

.profile-card,
.profile-state {
  padding: 28px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
}

.profile-card-heading {
  display: flex;
  align-items: center;
  gap: 18px;
  padding-bottom: 26px;
  border-bottom: 1px solid #e5e7eb;
}

.profile-avatar {
  width: 58px;
  height: 58px;
  display: grid;
  flex-shrink: 0;
  place-items: center;
  border-radius: 50%;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 23px;
  font-weight: 700;
}

.profile-card-heading h2 {
  margin: 0 0 6px;
  color: #1f2937;
  font-size: 21px;
}

.profile-card-heading p {
  margin: 0;
  color: #64748b;
  overflow-wrap: anywhere;
}

.profile-details {
  padding-top: 22px;
}

.profile-details h3 {
  margin: 0 0 18px;
  color: #374151;
  font-size: 16px;
}

.profile-details dl {
  margin: 0;
}

.profile-detail {
  display: grid;
  grid-template-columns: minmax(140px, 0.8fr) 1.5fr;
  gap: 18px;
  padding: 15px 0;
  border-bottom: 1px solid #f1f5f9;
}

.profile-detail:last-child {
  border-bottom: 0;
}

.profile-detail dt {
  color: #64748b;
  font-size: 14px;
}

.profile-detail dd {
  margin: 0;
  color: #1f2937;
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.profile-state h2 {
  margin-top: 0;
  color: #1f2937;
  font-size: 19px;
}

.profile-state p {
  color: #64748b;
  line-height: 1.6;
}

.profile-button {
  margin-top: 10px;
  padding: 10px 16px;
  border: 0;
  border-radius: 7px;
  background: #1d4ed8;
  color: #ffffff;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.profile-button:hover:not(:disabled) {
  background: #1e40af;
}

.profile-button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.loading-indicator {
  width: 26px;
  height: 26px;
  display: inline-block;
  border: 3px solid #dbeafe;
  border-top-color: #1d4ed8;
  border-radius: 50%;
  animation: profile-spin 0.8s linear infinite;
}

.error-state {
  border-color: #fecaca;
}

@keyframes profile-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 600px) {
  .profile-card,
  .profile-state {
    padding: 20px;
  }

  .profile-detail {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .profile-heading h1 {
    font-size: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loading-indicator {
    animation-duration: 2s;
  }
}
</style>