<template>
  <section
    class="restaurants-page"
    aria-labelledby="restaurants-title"
  >
    <header class="restaurants-heading">
      <div>
        <p class="eyebrow">
          WORKSPACE
        </p>
        <h1 id="restaurants-title">
          Your restaurants
        </h1>
        <p class="restaurants-description">
          View the restaurants you can access and create a new restaurant.
        </p>
      </div>
    </header>

    <p
      v-if="archiveSuccessMessage"
      class="feedback-message success-message"
      role="status"
      aria-live="polite"
      data-test="restaurant-archive-success"
    >
      {{ archiveSuccessMessage }}
    </p>

    <section
      class="restaurant-create-card"
      aria-labelledby="create-restaurant-title"
      data-test="restaurant-create-section"
    >
      <div class="section-heading">
        <h2 id="create-restaurant-title">
          Create a restaurant
        </h2>
        <p>
          Enter a name to create a restaurant in your workspace.
        </p>
      </div>

      <form
        class="restaurant-create-form"
        novalidate
        @submit.prevent="createRestaurant"
      >
        <div class="form-field">
          <label for="restaurant-name">
            Restaurant name
          </label>
          <input
            id="restaurant-name"
            v-model="newRestaurantName"
            type="text"
            name="name"
            autocomplete="organization"
            placeholder="Enter restaurant name"
            required
            :disabled="createRequestInProgress || status === 'loading'"
            :aria-invalid="Boolean(nameError)"
            :aria-describedby="nameError ? 'restaurant-name-error' : 'restaurant-name-help'"
            data-test="restaurant-name-input"
            @input="clearNameError"
          >
          <p
            id="restaurant-name-help"
            class="field-help"
          >
            Only the restaurant name is required.
          </p>
          <p
            v-if="nameError"
            id="restaurant-name-error"
            class="field-error"
            role="alert"
            data-test="restaurant-name-error"
          >
            {{ nameError }}
          </p>
        </div>

        <button
          class="primary-button create-button"
          type="submit"
          :disabled="createRequestInProgress || status === 'loading'"
          data-test="create-restaurant-button"
        >
          {{ createRequestInProgress ? 'Creating...' : 'Create restaurant' }}
        </button>
      </form>

      <p
        v-if="createErrorMessage"
        class="feedback-message error-message"
        role="alert"
        data-test="restaurant-create-error"
      >
        {{ createErrorMessage }}
      </p>

      <p
        v-if="successMessage"
        class="feedback-message success-message"
        role="status"
        aria-live="polite"
        data-test="restaurant-create-success"
      >
        {{ successMessage }}
      </p>

      <p
        v-if="refreshWarningMessage"
        class="feedback-message warning-message"
        role="status"
        aria-live="polite"
        data-test="restaurant-refresh-warning"
      >
        {{ refreshWarningMessage }}
      </p>
    </section>

    <section
      class="restaurant-list-section"
      aria-labelledby="restaurant-list-title"
    >
      <div class="list-heading">
        <div>
          <h2 id="restaurant-list-title">
            Accessible restaurants
          </h2>
          <p>
            Restaurants associated with your active membership.
          </p>
        </div>

        <button
          v-if="status === 'success'"
          class="secondary-button"
          type="button"
          :disabled="restaurantRequestInProgress || createRequestInProgress"
          data-test="refresh-restaurants-button"
          @click="loadRestaurants()"
        >
          {{ restaurantRequestInProgress ? 'Refreshing...' : 'Refresh list' }}
        </button>
      </div>

      <section
        v-if="status === 'loading'"
        class="restaurant-state"
        role="status"
        aria-live="polite"
        data-test="restaurants-loading"
      >
        <span
          class="loading-indicator"
          aria-hidden="true"
        />
        <p>Loading your restaurants...</p>
      </section>

      <section
        v-else-if="status === 'error'"
        class="restaurant-state error-state"
        role="alert"
        data-test="restaurants-error"
      >
        <h3>We couldn't load your restaurants</h3>
        <p>{{ loadErrorMessage }}</p>
        <button
          class="primary-button"
          type="button"
          :disabled="restaurantRequestInProgress"
          data-test="retry-restaurants-button"
          @click="loadRestaurants()"
        >
          Try again
        </button>
      </section>

      <section
        v-else-if="restaurants.length === 0"
        class="restaurant-state empty-state"
        role="status"
        data-test="restaurants-empty"
      >
        <h3>No restaurants yet</h3>
        <p>
          You do not currently have access to any restaurants.
          Create your first restaurant using the form above.
        </p>
      </section>

      <div
        v-else
        class="restaurant-grid"
        data-test="restaurants-list"
      >
        <article
          v-for="restaurant in restaurants"
          :key="restaurant.id"
          class="restaurant-card"
          data-test="restaurant-card"
        >
          <div class="restaurant-card-heading">
            <h3>{{ restaurant.name }}</h3>
            <span
              class="restaurant-status"
              :class="`status-${restaurant.status}`"
            >
              {{ formatRestaurantStatus(restaurant.status) }}
            </span>
          </div>

          <dl class="restaurant-details">
            <div class="restaurant-detail">
              <dt>Your access</dt>
              <dd>
                {{ formatMembershipRole(restaurant.membership_role) }}
              </dd>
            </div>
          </dl>

          <RouterLink
            :to="{
              name: 'restaurant-details',
              params: { id: restaurant.id },
            }"
            class="restaurant-details-link"
            data-test="restaurant-details-link"
          >
            View details
          </RouterLink>
        </article>
      </div>
    </section>
  </section>
</template>

<script>
import {
  createRestaurant,
  getRestaurants,
} from '../services/api.js';
import { authStore } from '../stores/auth.js';

export default {
  name: 'RestaurantsView',

  data() {
    return {
      status: 'loading',
      restaurants: [],
      restaurantRequestInProgress: false,
      createRequestInProgress: false,
      newRestaurantName: '',
      nameError: null,
      loadErrorMessage: null,
      createErrorMessage: null,
      successMessage: null,
      archiveSuccessMessage: null,
      refreshWarningMessage: null,
    };
  },

  mounted() {
    const routeQuery = this.$route?.query ?? {};

    if (routeQuery.archived === 'success') {
      this.archiveSuccessMessage =
        'Restaurant archived successfully. It is no longer in your active restaurant list.';

      const nextQuery = { ...routeQuery };
      delete nextQuery.archived;

      try {
        const navigation = this.$router?.replace?.({
          name: 'restaurants',
          query: nextQuery,
        });

        if (navigation && typeof navigation.catch === 'function') {
          navigation.catch(() => {});
        }
      } catch {
        // Keep the success feedback visible if query cleanup fails.
      }
    }

    this.loadRestaurants();
  },

  methods: {
    normalizeRestaurant(restaurant) {
      if (
        restaurant === null ||
        typeof restaurant !== 'object' ||
        Array.isArray(restaurant) ||
        typeof restaurant.id !== 'string' ||
        !restaurant.id.trim() ||
        typeof restaurant.name !== 'string' ||
        !restaurant.name.trim()
      ) {
        return null;
      }

      const allowedStatuses = [
        'active',
        'suspended',
        'archived',
      ];

      const allowedRoles = [
        'owner',
        'administrator',
        'staff',
      ];

      return {
        id: restaurant.id,
        name: restaurant.name.trim(),
        status: allowedStatuses.includes(restaurant.status)
          ? restaurant.status
          : 'unknown',
        membership_role: allowedRoles.includes(restaurant.membership_role)
          ? restaurant.membership_role
          : 'member',
      };
    },

    async redirectIfUnauthenticated(error) {
      if (
        error?.status !== 401 &&
        error?.code !== 'UNAUTHENTICATED'
      ) {
        return false;
      }

      authStore.invalidateSession();

      try {
        await this.$router.replace({
          name: 'login',
          query: {
            redirect: '/restaurants',
          },
        });
      } catch {
        // The protected-route guard also enforces authentication.
      }

      return true;
    },

    getSafeLoadError(error) {
      if (error?.code === 'NETWORK_ERROR') {
        return 'Unable to reach the server. Check your connection and try again.';
      }

      return 'Your restaurants could not be loaded right now. Please try again.';
    },

    getSafeCreateError(error) {
      if (error?.code === 'NETWORK_ERROR') {
        return 'Unable to reach the server. Check your connection and try again.';
      }

      if (
        error?.code === 'VALIDATION_ERROR' ||
        error?.code === 'INVALID_RESTAURANT_DATA'
      ) {
        return 'Enter a valid restaurant name and try again.';
      }

      if (error?.code === 'CSRF_TOKEN_INVALID') {
        return 'We could not verify your request. Refresh the page and try again.';
      }

      if (error?.name === 'TypeError') {
        return 'Your session could not be verified. Refresh the page and try again.';
      }

      return 'The restaurant could not be created right now. Please try again.';
    },

    async loadRestaurants({ silent = false } = {}) {
      if (this.restaurantRequestInProgress) {
        return;
      }

      this.restaurantRequestInProgress = true;

      if (!silent) {
        this.status = 'loading';
        this.loadErrorMessage = null;
        this.refreshWarningMessage = null;
      }

      try {
        const result = await getRestaurants();
        const records = result?.data?.restaurants;

        if (!Array.isArray(records)) {
          throw new Error('INVALID_RESTAURANT_RESPONSE');
        }

        const normalizedRestaurants = records.map(
          (restaurant) => this.normalizeRestaurant(restaurant),
        );

        if (normalizedRestaurants.some((restaurant) => restaurant === null)) {
          throw new Error('INVALID_RESTAURANT_RECORD');
        }

        this.restaurants = normalizedRestaurants;
        this.status = 'success';
        this.loadErrorMessage = null;
        this.refreshWarningMessage = null;
      } catch (error) {
        if (await this.redirectIfUnauthenticated(error)) {
          return;
        }

        if (silent) {
          this.refreshWarningMessage =
            'The restaurant was created, but the list could not be refreshed. Try refreshing the list again.';

          if (this.restaurants.length === 0) {
            this.status = 'error';
            this.loadErrorMessage =
              'The restaurant was created, but the updated list could not be retrieved.';
          }
        } else {
          this.status = 'error';
          this.loadErrorMessage = this.getSafeLoadError(error);
        }
      } finally {
        this.restaurantRequestInProgress = false;
      }
    },

    clearNameError() {
      if (this.newRestaurantName.trim()) {
        this.nameError = null;
      }

      this.createErrorMessage = null;
    },

    async createRestaurant() {
      if (
        this.createRequestInProgress ||
        this.status === 'loading'
      ) {
        return;
      }

      const name = this.newRestaurantName.trim();

      this.nameError = null;
      this.createErrorMessage = null;
      this.successMessage = null;
      this.refreshWarningMessage = null;

      if (!name) {
        this.nameError = 'Enter a restaurant name.';
        return;
      }

      this.createRequestInProgress = true;

      try {
        const result = await createRestaurant({
          name,
          csrfToken: authStore.state.csrfToken,
        });

        const createdRestaurant = this.normalizeRestaurant(
          result?.data?.restaurant,
        );

        if (createdRestaurant) {
          this.restaurants = [
            createdRestaurant,
            ...this.restaurants.filter(
              (restaurant) => restaurant.id !== createdRestaurant.id,
            ),
          ];
          this.status = 'success';
        }

        this.newRestaurantName = '';
        this.successMessage = `${name} was created successfully.`;

        // Keep the successful creation visible even if this refresh fails.
        await this.loadRestaurants({ silent: true });
      } catch (error) {
        if (await this.redirectIfUnauthenticated(error)) {
          return;
        }

        this.createErrorMessage = this.getSafeCreateError(error);
      } finally {
        this.createRequestInProgress = false;
      }
    },

    formatMembershipRole(role) {
      const labels = {
        owner: 'Owner',
        administrator: 'Administrator',
        staff: 'Staff',
        member: 'Member',
      };

      return labels[role] || 'Member';
    },

    formatRestaurantStatus(status) {
      const labels = {
        active: 'Active',
        suspended: 'Suspended',
        archived: 'Archived',
        unknown: 'Unknown',
      };

      return labels[status] || 'Unknown';
    },
  },
};
</script>

<style scoped>
.restaurants-page {
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  color: #263238;
}

.restaurants-heading {
  margin-bottom: 28px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1.2px;
}

.restaurants-heading h1 {
  margin: 0;
  color: #1f2937;
  font-size: 28px;
}

.restaurants-description {
  margin-top: 9px;
  color: #64748b;
  line-height: 1.6;
}

.restaurant-create-card,
.restaurant-state,
.restaurant-card {
  padding: 24px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
}

.restaurant-create-card {
  margin-bottom: 32px;
}

.section-heading h2,
.list-heading h2 {
  margin: 0;
  color: #1f2937;
  font-size: 19px;
}

.section-heading p,
.list-heading p {
  margin: 7px 0 0;
  color: #64748b;
  font-size: 14px;
  line-height: 1.6;
}

.restaurant-create-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 16px;
  margin-top: 22px;
}

.form-field {
  display: grid;
  gap: 8px;
}

.form-field label {
  color: #374151;
  font-size: 14px;
  font-weight: 600;
}

.form-field input {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  background: #ffffff;
  color: #1f2937;
  font: inherit;
  font-size: 14px;
}

.form-field input:focus {
  border-color: #1d4ed8;
  outline: 3px solid #dbeafe;
}

.form-field input:disabled {
  background: #f8fafc;
  cursor: not-allowed;
}

.field-help {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}

.field-error {
  margin: 0;
  color: #b91c1c;
  font-size: 13px;
}

.primary-button,
.secondary-button {
  min-height: 42px;
  padding: 10px 16px;
  border: 0;
  border-radius: 7px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.primary-button {
  background: #1d4ed8;
  color: #ffffff;
}

.primary-button:hover:not(:disabled) {
  background: #1e40af;
}

.secondary-button {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #374151;
}

.secondary-button:hover:not(:disabled) {
  background: #f8fafc;
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.create-button {
  white-space: nowrap;
}

.feedback-message {
  margin: 16px 0 0;
  padding: 11px 13px;
  border-radius: 7px;
  font-size: 14px;
  line-height: 1.5;
}

.error-message {
  background: #fef2f2;
  color: #991b1b;
}

.success-message {
  background: #f0fdf4;
  color: #166534;
}

.warning-message {
  background: #fffbeb;
  color: #92400e;
}

.list-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.restaurant-state {
  padding: 28px;
}

.restaurant-state h3 {
  margin: 0 0 8px;
  color: #1f2937;
  font-size: 17px;
}

.restaurant-state p {
  margin: 0;
  color: #64748b;
  line-height: 1.6;
}

.restaurant-state .primary-button {
  margin-top: 16px;
}

.empty-state {
  background: #f8fafc;
}

.error-state {
  border-color: #fecaca;
}

.loading-indicator {
  width: 26px;
  height: 26px;
  display: inline-block;
  margin-bottom: 12px;
  border: 3px solid #dbeafe;
  border-top-color: #1d4ed8;
  border-radius: 50%;
  animation: restaurant-spin 0.8s linear infinite;
}

.restaurant-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 16px;
}

.restaurant-card {
  min-width: 0;
}

.restaurant-card-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.restaurant-card-heading h3 {
  margin: 0;
  color: #1f2937;
  font-size: 17px;
  overflow-wrap: anywhere;
}

.restaurant-status {
  flex-shrink: 0;
  padding: 5px 9px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 11px;
  font-weight: 600;
}

.status-active {
  background: #f0fdf4;
  color: #166534;
}

.status-suspended,
.status-archived {
  background: #fef2f2;
  color: #991b1b;
}

.restaurant-details-link {
  display: inline-block;
  margin-top: 16px;
  color: #1d4ed8;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
}

.restaurant-details-link:hover {
  text-decoration: underline;
}

.restaurant-details-link:focus-visible {
  outline: 3px solid #93c5fd;
  outline-offset: 3px;
  border-radius: 3px;
}

.restaurant-details {
  margin: 20px 0 0;
  padding-top: 14px;
  border-top: 1px solid #f1f5f9;
}

.restaurant-detail {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
}

.restaurant-detail dt {
  color: #64748b;
}

.restaurant-detail dd {
  margin: 0;
  color: #374151;
  font-weight: 600;
}

@keyframes restaurant-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 600px) {
  .restaurant-create-card,
  .restaurant-state,
  .restaurant-card {
    padding: 20px;
  }

  .restaurants-heading h1 {
    font-size: 24px;
  }

  .restaurant-create-form {
    grid-template-columns: 1fr;
  }

  .create-button {
    width: 100%;
  }

  .list-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .restaurant-detail {
    align-items: flex-start;
    flex-direction: column;
    gap: 5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loading-indicator {
    animation: none;
  }
}
</style>
