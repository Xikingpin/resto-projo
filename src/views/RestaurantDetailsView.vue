<template>
  <section
    class="restaurant-details-page"
    aria-labelledby="restaurant-details-title"
  >
    <header class="details-heading">
      <RouterLink
        :to="{ name: 'restaurants' }"
        class="back-link"
        data-test="back-to-restaurants"
      >
        Back to restaurants
      </RouterLink>

      <p class="eyebrow">
        RESTAURANT WORKSPACE
      </p>

      <h1 id="restaurant-details-title">
        Restaurant details
      </h1>

      <p class="details-description">
        View and manage your restaurant information.
      </p>
    </header>

    <section
      v-if="status === 'loading'"
      class="details-state"
      role="status"
      aria-live="polite"
      data-test="restaurant-details-loading"
    >
      <span
        class="loading-indicator"
        aria-hidden="true"
      />
      <p>Loading restaurant details...</p>
    </section>

    <section
      v-else-if="status === 'not-found'"
      class="details-state"
      role="status"
      data-test="restaurant-details-not-found"
    >
      <h2>Restaurant unavailable</h2>
      <p>
        This restaurant is unavailable or you do not have permission
        to view it.
      </p>
    </section>

    <section
      v-else-if="status === 'error'"
      class="details-state error-state"
      role="alert"
      data-test="restaurant-details-error"
    >
      <h2>We couldn't load this restaurant</h2>
      <p>{{ errorMessage }}</p>

      <button
        type="button"
        class="primary-button"
        data-test="retry-restaurant-details"
        @click="loadRestaurant()"
      >
        Try again
      </button>
    </section>

    <section
      v-else-if="status === 'success' && restaurant"
      class="details-card"
      aria-label="Restaurant information"
      data-test="restaurant-details-content"
    >
      <h2
        class="restaurant-name"
        data-test="restaurant-name"
      >
        {{ restaurant.name }}
      </h2>

      <div
        v-if="canEdit"
        class="details-actions"
        data-test="restaurant-edit-actions"
      >
        <button
          v-if="!isEditing"
          type="button"
          class="primary-button"
          data-test="open-restaurant-edit"
          @click="beginEditing"
        >
          Edit name
        </button>

        <button
          v-if="canArchive"
          ref="openArchiveButton"
          type="button"
          class="danger-button"
          data-test="open-archive-confirmation"
          @click="openArchiveConfirmation"
        >
          Archive restaurant
        </button>
        <RouterLink
          v-if="canManageStaff"
          :to="{ name: 'restaurant-staff', params: { id: restaurant.id } }"
          class="primary-button staff-management-link"
          data-test="manage-restaurant-staff"
        >
          Manage staff
        </RouterLink>
      </div>

      <p
        v-if="successMessage"
        class="success-message"
        role="status"
        data-test="restaurant-update-success"
      >
        {{ successMessage }}
      </p>

      <p
        v-if="archiveSuccessMessage"
        class="success-message"
        role="status"
        data-test="restaurant-archive-success"
      >
        {{ archiveSuccessMessage }}
      </p>

      <div
        v-if="isArchiveConfirmationOpen"
        class="dialog-backdrop"
        data-test="archive-confirmation-backdrop"
        @click.self="closeArchiveConfirmation"
      >
        <section
          ref="archiveDialog"
          class="confirmation-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="archive-dialog-title"
          aria-describedby="archive-dialog-description"
          tabindex="-1"
          data-test="archive-confirmation-dialog"
          @keydown="handleArchiveDialogKeydown"
        >
          <h2 id="archive-dialog-title">
            Archive this restaurant?
          </h2>

          <p id="archive-dialog-description">
            <strong>{{ restaurant.name }}</strong> will no longer be
            available in your active restaurant workspace. Its historical
            records and membership records will be retained.
          </p>

          <p
            v-if="archiveErrorMessage"
            class="update-error"
            role="alert"
            data-test="restaurant-archive-error"
          >
            {{ archiveErrorMessage }}
          </p>

          <div class="edit-form-actions">
            <button
              ref="cancelArchiveButton"
              type="button"
              class="secondary-button"
              :disabled="archiveRequestInProgress"
              data-test="cancel-restaurant-archive"
              @click="closeArchiveConfirmation"
            >
              Cancel
            </button>

            <button
              type="button"
              class="danger-button"
              :disabled="archiveRequestInProgress"
              data-test="confirm-restaurant-archive"
              @click="archiveCurrentRestaurant"
            >
              {{ archiveRequestInProgress ? 'Archiving...' : 'Confirm archive' }}
            </button>
          </div>
        </section>
      </div>

      <form
        v-if="isEditing"
        class="edit-name-form"
        data-test="restaurant-edit-form"
        @submit.prevent="saveRestaurantName"
      >
        <div class="form-field">
          <label for="restaurant-name-input">
            Restaurant name
          </label>

          <input
            id="restaurant-name-input"
            v-model="editName"
            type="text"
            autocomplete="organization"
            required
            :disabled="updateRequestInProgress"
            :aria-invalid="editNameError ? 'true' : 'false'"
            :aria-describedby="editNameError ? 'restaurant-name-error' : undefined"
            data-test="restaurant-name-input"
          >

          <p
            v-if="editNameError"
            id="restaurant-name-error"
            class="field-error"
            data-test="restaurant-name-error"
          >
            {{ editNameError }}
          </p>
        </div>

        <p
          v-if="updateErrorMessage"
          class="update-error"
          role="alert"
          data-test="restaurant-update-error"
        >
          {{ updateErrorMessage }}
        </p>

        <div class="edit-form-actions">
          <button
            type="submit"
            class="primary-button"
            :disabled="updateRequestInProgress"
            data-test="save-restaurant-name"
          >
            {{ updateRequestInProgress ? 'Saving...' : 'Save changes' }}
          </button>

          <button
            type="button"
            class="secondary-button"
            :disabled="updateRequestInProgress"
            data-test="cancel-restaurant-edit"
            @click="cancelEditing"
          >
            Cancel
          </button>
        </div>
      </form>

      <dl class="details-metadata">
        <div>
          <dt>Restaurant ID</dt>
          <dd data-test="restaurant-id">
            {{ restaurant.id }}
          </dd>
        </div>

        <div v-if="restaurant.status">
          <dt>Status</dt>
          <dd data-test="restaurant-status">
            {{ formatLabel(restaurant.status) }}
          </dd>
        </div>

        <div v-if="restaurant.membershipRole">
          <dt>Your access</dt>
          <dd data-test="restaurant-membership-role">
            {{ formatLabel(restaurant.membershipRole) }}
          </dd>
        </div>

        <div v-if="restaurant.createdAt">
          <dt>Created</dt>
          <dd>
            <time
              :datetime="restaurant.createdAt"
              data-test="restaurant-created-at"
            >
              {{ formatDate(restaurant.createdAt) }}
            </time>
          </dd>
        </div>

        <div v-if="restaurant.updatedAt">
          <dt>Last updated</dt>
          <dd>
            <time
              :datetime="restaurant.updatedAt"
              data-test="restaurant-updated-at"
            >
              {{ formatDate(restaurant.updatedAt) }}
            </time>
          </dd>
        </div>
      </dl>
    </section>
  </section>
</template>

<script>
import { archiveRestaurant, getRestaurant, updateRestaurant } from '../services/api.js';
import { authStore } from '../stores/auth.js';

export default {
  name: 'RestaurantDetailsView',

  props: {
    id: {
      type: String,
      required: true,
    },
  },

  data() {
    return {
      status: 'loading',
      restaurant: null,
      errorMessage: null,
      loadRequestSequence: 0,
      updateRequestSequence: 0,
      isEditing: false,
      editName: '',
      editNameError: null,
      updateErrorMessage: null,
      successMessage: null,
      updateRequestInProgress: false,
      isArchiveConfirmationOpen: false,
      archiveRequestInProgress: false,
      archiveRequestSequence: 0,
      archiveErrorMessage: null,
      archiveSuccessMessage: null,
    };
  },

  computed: {
    canEdit() {
      return (
        this.restaurant !== null &&
        this.restaurant.status === 'active' &&
        ['owner', 'administrator'].includes(
          this.restaurant.membershipRole,
        )
      );
    },

    canManageStaff() {
      return (
        this.restaurant !== null &&
        this.restaurant.status === 'active' &&
        ['owner', 'administrator'].includes(
          this.restaurant.membershipRole,
        )
      );
    },
    canArchive() {
      return (
        this.restaurant !== null &&
        this.restaurant.status === 'active' &&
        this.restaurant.membershipRole === 'owner'
      );
    },
  },
  watch: {
    id: {
      immediate: true,
      handler() {
        this.updateRequestSequence += 1;
        this.updateRequestInProgress = false;
        this.archiveRequestSequence += 1;
        this.archiveRequestInProgress = false;
        this.isArchiveConfirmationOpen = false;
        this.archiveErrorMessage = null;
        this.archiveSuccessMessage = null;
        this.isEditing = false;
        this.editName = '';
        this.editNameError = null;
        this.updateErrorMessage = null;
        this.successMessage = null;
        this.loadRestaurant();
      },
    },
  },

  beforeUnmount() {
    // Ignore responses belonging to a view that is no longer active.
    this.loadRequestSequence += 1;
    this.updateRequestSequence += 1;
    this.archiveRequestSequence += 1;
  },


  methods: {
    beginEditing() {
      if (!this.canEdit || this.updateRequestInProgress) {
        return;
      }

      this.editName = this.restaurant.name;
      this.editNameError = null;
      this.updateErrorMessage = null;
      this.successMessage = null;
      this.isEditing = true;
    },

    cancelEditing() {
      if (this.updateRequestInProgress) {
        return;
      }

      this.isEditing = false;
      this.editName = '';
      this.editNameError = null;
      this.updateErrorMessage = null;
    },

    getSafeUpdateError(error) {
      if (error?.code === 'NETWORK_ERROR') {
        return 'Unable to reach the server. Check your connection and try again.';
      }

      if (
        error?.code === 'VALIDATION_ERROR' ||
        error?.status === 400
      ) {
        return 'Enter a valid restaurant name and try again.';
      }

      return 'The restaurant name could not be updated right now. Please try again.';
    },

    openArchiveConfirmation() {
      if (!this.canArchive || this.archiveRequestInProgress) {
        return;
      }

      this.archiveErrorMessage = null;
      this.archiveSuccessMessage = null;
      this.isArchiveConfirmationOpen = true;

      this.$nextTick(() => {
        this.$refs.cancelArchiveButton?.focus();
      });
    },

    closeArchiveConfirmation() {
      if (this.archiveRequestInProgress) {
        return;
      }

      this.isArchiveConfirmationOpen = false;
      this.archiveErrorMessage = null;

      this.$nextTick(() => {
        this.$refs.openArchiveButton?.focus();
      });
    },

    handleArchiveDialogKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeArchiveConfirmation();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const dialog = this.$refs.archiveDialog;

      const focusableElements = dialog?.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );

      if (!focusableElements?.length) {
        event.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const activeElement = dialog.ownerDocument.activeElement;

      if (
        event.shiftKey &&
        (
          activeElement === firstElement ||
          !dialog.contains(activeElement)
        )
      ) {
        event.preventDefault();
        lastElement.focus();
      } else if (
        !event.shiftKey &&
        (
          activeElement === lastElement ||
          !dialog.contains(activeElement)
        )
      ) {
        event.preventDefault();
        firstElement.focus();
      }
    },

    getSafeArchiveError(error) {
      if (error?.code === 'NETWORK_ERROR') {
        return 'Unable to reach the server. Check your connection and try again.';
      }

      return 'The restaurant could not be archived right now. Please try again.';
    },

    async archiveCurrentRestaurant() {
      if (
        !this.canArchive ||
        this.status !== 'success' ||
        !this.restaurant ||
        !this.isArchiveConfirmationOpen ||
        this.archiveRequestInProgress
      ) {
        return;
      }

      const requestedId = this.id;
      const restaurantName = this.restaurant.name;
      const requestSequence = ++this.archiveRequestSequence;

      this.archiveErrorMessage = null;
      this.archiveRequestInProgress = true;

      try {
        const result = await archiveRestaurant({
          restaurantId: requestedId,
          csrfToken: authStore.state.csrfToken,
        });

        if (
          requestSequence !== this.archiveRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const archivedRestaurant = this.normalizeRestaurant(
          result?.data?.restaurant,
          requestedId,
        );

        if (
          !archivedRestaurant ||
          archivedRestaurant.status !== 'archived'
        ) {
          this.archiveErrorMessage =
            'The server did not confirm that this restaurant was archived. Please try again.';
          return;
        }

        this.restaurant = archivedRestaurant;
        this.isEditing = false;
        this.editName = '';
        this.isArchiveConfirmationOpen = false;
        this.archiveSuccessMessage = `${restaurantName} was archived successfully.`;

        try {
          await this.$router.replace({
            name: 'restaurants',
            query: {
              archived: 'success',
            },
          });
        } catch {
          // Keep the success message and back link visible if navigation fails.
        }
      } catch (error) {
        if (
          requestSequence !== this.archiveRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const redirectPath =
          this.$route?.fullPath ||
          `/restaurants/${encodeURIComponent(requestedId)}`;

        if (
          await this.redirectIfUnauthenticated(error, redirectPath)
        ) {
          return;
        }

        if (
          error?.status === 404 ||
          error?.code === 'RESTAURANT_NOT_FOUND'
        ) {
          this.status = 'not-found';
          this.restaurant = null;
          this.isArchiveConfirmationOpen = false;
          return;
        }

        this.archiveErrorMessage = this.getSafeArchiveError(error);
      } finally {
        if (
          requestSequence === this.archiveRequestSequence &&
          requestedId === this.id
        ) {
          this.archiveRequestInProgress = false;
        }
      }
    },

    async saveRestaurantName() {
      if (
        !this.canEdit ||
        this.status !== 'success' ||
        !this.restaurant ||
        !this.isEditing ||
        this.updateRequestInProgress
      ) {
        return;
      }

      const name = this.editName.trim();

      this.editNameError = null;
      this.updateErrorMessage = null;
      this.successMessage = null;

      if (!name) {
        this.editNameError = 'Enter a restaurant name.';
        return;
      }

      if (name === this.restaurant.name) {
        this.cancelEditing();
        return;
      }

      const requestedId = this.id;
      const requestSequence = ++this.updateRequestSequence;

      this.updateRequestInProgress = true;

      try {
        const result = await updateRestaurant({
          restaurantId: requestedId,
          name,
          csrfToken: authStore.state.csrfToken,
        });

        if (
          requestSequence !== this.updateRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const updatedRestaurant = this.normalizeRestaurant(
          result?.data?.restaurant,
          requestedId,
        );

        if (!updatedRestaurant) {
          this.updateErrorMessage =
            'The server returned an unexpected response. Please try again.';
          return;
        }

        this.restaurant = updatedRestaurant;
        this.isEditing = false;
        this.editName = '';
        this.successMessage = 'Restaurant name updated successfully.';
      } catch (error) {
        if (
          requestSequence !== this.updateRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const redirectPath =
          this.$route?.fullPath ||
          `/restaurants/${encodeURIComponent(requestedId)}`;

        if (
          await this.redirectIfUnauthenticated(error, redirectPath)
        ) {
          return;
        }

        if (
          error?.status === 404 ||
          error?.code === 'RESTAURANT_NOT_FOUND'
        ) {
          this.status = 'not-found';
          this.restaurant = null;
          this.isEditing = false;
          return;
        }

        this.updateErrorMessage = this.getSafeUpdateError(error);
      } finally {
        if (
          requestSequence === this.updateRequestSequence &&
          requestedId === this.id
        ) {
          this.updateRequestInProgress = false;
        }
      }
    },

    normalizeRestaurant(restaurant, requestedId) {
      if (
        !restaurant ||
        typeof restaurant !== 'object' ||
        Array.isArray(restaurant) ||
        typeof restaurant.id !== 'string' ||
        restaurant.id !== requestedId ||
        typeof restaurant.name !== 'string' ||
        !restaurant.name.trim()
      ) {
        return null;
      }

      return {
        id: restaurant.id,
        name: restaurant.name.trim(),
        status:
          typeof restaurant.status === 'string'
            ? restaurant.status
            : null,
        membershipRole:
          typeof restaurant.membership_role === 'string'
            ? restaurant.membership_role
            : null,
        createdAt:
          typeof restaurant.created_at === 'string'
            ? restaurant.created_at
            : null,
        updatedAt:
          typeof restaurant.updated_at === 'string'
            ? restaurant.updated_at
            : null,
      };
    },

    async redirectIfUnauthenticated(error, redirectPath) {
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
            redirect: redirectPath,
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

      return 'The restaurant details could not be loaded right now. Please try again.';
    },

    formatLabel(value) {
      return value
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (character) => character.toUpperCase());
    },

    formatDate(value) {
      const date = new Date(value);

      if (Number.isNaN(date.getTime())) {
        return value;
      }

      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    },

    async loadRestaurant() {
      const requestedId = this.id;
      const requestSequence = ++this.loadRequestSequence;

      this.status = 'loading';
      this.restaurant = null;
      this.errorMessage = null;

      try {
        const result = await getRestaurant(requestedId);

        if (
          requestSequence !== this.loadRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const normalizedRestaurant = this.normalizeRestaurant(
          result?.data?.restaurant,
          requestedId,
        );

        if (!normalizedRestaurant) {
          this.status = 'error';
          this.errorMessage =
            'The server returned an unexpected restaurant response. Please try again.';
          return;
        }

        this.restaurant = normalizedRestaurant;
        this.status = 'success';
      } catch (error) {
        if (
          requestSequence !== this.loadRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const redirectPath =
          this.$route?.fullPath ||
          `/restaurants/${encodeURIComponent(requestedId)}`;

        if (
          await this.redirectIfUnauthenticated(error, redirectPath)
        ) {
          return;
        }

        if (
          error?.status === 404 ||
          error?.code === 'RESTAURANT_NOT_FOUND'
        ) {
          this.status = 'not-found';
          return;
        }

        this.errorMessage = this.getSafeLoadError(error);
        this.status = 'error';
      }
    },
  },
};
</script>

<style scoped>
.restaurant-details-page {
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  color: #263238;
}

.details-heading {
  margin-bottom: 28px;
}

.back-link {
  display: inline-block;
  margin-bottom: 24px;
  color: #1d4ed8;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  text-decoration: underline;
}

.back-link:focus-visible,
.primary-button:focus-visible {
  outline: 3px solid #93c5fd;
  outline-offset: 3px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1.2px;
}

.details-heading h1 {
  margin: 0;
  color: #1f2937;
  font-size: 28px;
}

.details-description {
  margin-top: 9px;
  color: #64748b;
  line-height: 1.6;
}

.details-card,
.details-state {
  padding: 24px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
}

.details-state {
  padding: 28px;
}

.details-state h2 {
  margin: 0 0 8px;
  color: #1f2937;
  font-size: 19px;
}

.details-state p {
  margin: 0;
  color: #64748b;
  line-height: 1.6;
}

.error-state {
  border-color: #fecaca;
}

.restaurant-name {
  margin: 0 0 24px;
  color: #1f2937;
  font-size: 22px;
}

.details-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-bottom: 18px;
}
.staff-management-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
}

.danger-button {
  min-height: 40px;
  padding: 9px 15px;
  border: 1px solid #b91c1c;
  border-radius: 7px;
  background: #ffffff;
  color: #b91c1c;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.danger-button:hover:not(:disabled) {
  background: #fef2f2;
}

.danger-button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.danger-button:focus-visible {
  outline: 3px solid #fecaca;
  outline-offset: 3px;
}

.dialog-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  overflow-y: auto;
  padding: 20px;
  background: rgb(15 23 42 / 55%);
}

.confirmation-dialog {
  width: 100%;
  max-width: 460px;
  padding: 24px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 20px 45px rgb(15 23 42 / 20%);
}

.confirmation-dialog h2 {
  margin: 0 0 12px;
  color: #1f2937;
  font-size: 20px;
}

.confirmation-dialog > p {
  color: #64748b;
  font-size: 14px;
  line-height: 1.65;
}

.confirmation-dialog strong {
  color: #334155;
}

.confirmation-dialog .edit-form-actions {
  justify-content: flex-end;
  margin-top: 22px;
}


.success-message {
  margin: 0 0 18px;
  padding: 12px 14px;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  background: #f0fdf4;
  color: #166534;
  font-size: 14px;
  line-height: 1.5;
}

.edit-name-form {
  margin-bottom: 24px;
  padding: 20px;
  border: 1px solid #dbeafe;
  border-radius: 10px;
  background: #f8fafc;
}

.form-field {
  display: grid;
  gap: 8px;
}

.form-field label {
  color: #334155;
  font-size: 14px;
  font-weight: 600;
}

.form-field input {
  width: 100%;
  min-height: 42px;
  padding: 9px 11px;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  background: #ffffff;
  color: #1f2937;
  font: inherit;
}

.form-field input:focus-visible {
  outline: 3px solid #bfdbfe;
  border-color: #1d4ed8;
}

.form-field input:disabled {
  background: #f1f5f9;
  cursor: not-allowed;
}

.field-error,
.update-error {
  margin: 0;
  color: #b91c1c;
  font-size: 13px;
  line-height: 1.5;
}

.update-error {
  margin-top: 12px;
}

.edit-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.primary-button,
.secondary-button {
  min-height: 40px;
  padding: 9px 15px;
  border-radius: 7px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.primary-button {
  border: 0;
  background: #1d4ed8;
  color: #ffffff;
}

.primary-button:hover:not(:disabled) {
  background: #1e40af;
}

.secondary-button {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
}

.secondary-button:hover:not(:disabled) {
  background: #f1f5f9;
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.primary-button:focus-visible,
.secondary-button:focus-visible {
  outline: 3px solid #93c5fd;
  outline-offset: 3px;
}

.details-metadata {
  display: grid;
  gap: 18px;
  margin: 0;
}

.details-metadata > div {
  display: grid;
  grid-template-columns: minmax(130px, 180px) minmax(0, 1fr);
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid #f1f5f9;
}

.details-metadata > div:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.details-metadata dt {
  color: #64748b;
  font-size: 14px;
  font-weight: 600;
}

.details-metadata dd {
  min-width: 0;
  margin: 0;
  color: #334155;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.primary-button {
  margin-top: 18px;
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

.primary-button:hover {
  background: #1e40af;
}

.loading-indicator {
  display: inline-block;
  width: 26px;
  height: 26px;
  margin-bottom: 12px;
  border: 3px solid #dbeafe;
  border-top-color: #1d4ed8;
  border-radius: 50%;
  animation: details-spin 0.8s linear infinite;
}

@keyframes details-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 600px) {
  .details-heading h1 {
    font-size: 24px;
  }

  .details-card,
  .details-state {
    padding: 20px;
  }

  .details-metadata > div {
    grid-template-columns: 1fr;
    gap: 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loading-indicator {
    animation: none;
  }
}
</style>