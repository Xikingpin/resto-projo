<template>
  <section
    class="restaurant-staff-page"
    aria-labelledby="staff-management-title"
  >
    <header class="staff-heading">
      <RouterLink
        :to="{ name: 'restaurant-details', params: { id } }"
        class="back-link"
        data-test="back-to-restaurant"
      >
        Back to restaurant
      </RouterLink>

      <p class="eyebrow">
        RESTAURANT WORKSPACE
      </p>

      <h1 id="staff-management-title">
        Staff management
      </h1>

      <p
        v-if="restaurantName"
        class="staff-description"
        data-test="staff-restaurant-name"
      >
        {{ restaurantName }}
      </p>

      <p
        v-else
        class="staff-description"
      >
        View memberships belonging to this restaurant.
      </p>
    </header>

    <section
      v-if="status === 'loading'"
      class="staff-state"
      role="status"
      aria-live="polite"
      data-test="staff-loading"
    >
      <span
        class="loading-indicator"
        aria-hidden="true"
      />
      <p>Loading restaurant team...</p>
    </section>

    <section
      v-else-if="status === 'not-found'"
      class="staff-state"
      role="status"
      data-test="staff-not-found"
    >
      <h2>Staff management unavailable</h2>
      <p>
        This restaurant or its staff directory is unavailable,
        or you do not have permission to view it.
      </p>
    </section>

    <section
      v-else-if="status === 'error'"
      class="staff-state error-state"
      role="alert"
      data-test="staff-error"
    >
      <h2>We couldn't load the restaurant team</h2>
      <p>{{ errorMessage }}</p>

      <button
        type="button"
        class="primary-button"
        data-test="retry-staff-directory"
        @click="loadStaff"
      >
        Try again
      </button>
    </section>

    <section
      v-else-if="status === 'success'"
      class="staff-directory"
      aria-labelledby="staff-directory-title"
      data-test="staff-directory"
    >
      <header class="directory-heading">
        <div>
          <h2 id="staff-directory-title">
            Team members
          </h2>
          <p data-test="staff-member-count">
            {{ memberships.length }}
            {{ memberships.length === 1 ? 'member' : 'members' }}
          </p>
        </div>
      </header>

      <form
        v-if="canAddStaff"
        class="add-member-form"
        data-test="add-member-form"
        @submit.prevent="addStaff"
      >
        <div class="add-member-field">
          <label for="new-member-email">Registered email address</label>
          <input
            id="new-member-email"
            v-model.trim="newMemberEmail"
            data-test="new-member-email"
            type="email"
            name="email"
            autocomplete="email"
            maxlength="254"
            required
            :disabled="isSubmittingMember"
            placeholder="name@example.com"
          >
        </div>

        <div class="add-member-field">
          <label for="new-member-role">Restaurant role</label>
          <select
            id="new-member-role"
            v-model="newMemberRole"
            data-test="new-member-role"
            name="role"
            :disabled="isSubmittingMember"
          >
            <option value="staff">
              Staff
            </option>
            <option
              v-if="canAddAdministrator"
              value="administrator"
            >
              Administrator
            </option>
          </select>
        </div>

        <div class="add-member-submit">
          <button
            type="submit"
            class="primary-button"
            data-test="add-member-submit"
            :disabled="isSubmittingMember || !newMemberEmail.trim()"
          >
            {{ isSubmittingMember ? 'Adding member...' : 'Add member' }}
          </button>
        </div>

        <p
          v-if="formError"
          class="add-member-message add-member-message--error"
          data-test="add-member-error"
          role="alert"
        >
          {{ formError }}
        </p>

        <p
          v-if="successMessage"
          class="add-member-message add-member-message--success"
          data-test="add-member-success"
          role="status"
        >
          {{ successMessage }}
        </p>
      </form>

      <p
        v-if="actionError"
        class="membership-feedback membership-feedback--error"
        data-test="membership-action-error"
        role="alert"
      >
        {{ actionError }}
      </p>

      <p
        v-if="actionMessage"
        class="membership-feedback membership-feedback--success"
        data-test="membership-action-success"
        role="status"
      >
        {{ actionMessage }}
      </p>

      <p
        v-if="memberships.length === 0"
        class="staff-empty-state"
        data-test="staff-empty"
      >
        There are no visible staff memberships in this restaurant yet.
      </p>

      <ul
        v-else
        class="membership-list"
        data-test="staff-membership-list"
      >
        <li
          v-for="membership in memberships"
          :key="membership.id"
          class="membership-card"
          :data-test="`staff-member-${membership.id}`"
        >
          <div class="member-identity">
            <h3>{{ membership.name }}</h3>
            <p>{{ membership.email }}</p>
          </div>

          <dl class="membership-details">
            <div>
              <dt>Restaurant role</dt>
              <dd data-test="membership-role">
                {{ formatLabel(membership.role) }}
              </dd>
            </div>

            <div>
              <dt>Membership status</dt>
              <dd
                :class="`status-${membership.status}`"
                data-test="membership-status"
              >
                {{ formatLabel(membership.status) }}
              </dd>
            </div>
          </dl>
          <div
            class="membership-actions"
            data-test="membership-actions"
          >
            <div
              v-if="canChangeMembershipRole(membership)"
              class="membership-role-editor"
            >
              <label :for="`membership-role-${membership.id}`">
                Change role
              </label>
              <select
                :id="`membership-role-${membership.id}`"
                v-model="membership.roleDraft"
                data-test="membership-role-select"
                :disabled="pendingMembershipActionId !== null"
              >
                <option value="staff">
                  Staff
                </option>
                <option
                  v-if="restaurantRole === 'owner'"
                  value="administrator"
                >
                  Administrator
                </option>
              </select>
              <button
                type="button"
                class="secondary-button"
                data-test="save-membership-role"
                :disabled="pendingMembershipActionId !== null || membership.roleDraft === membership.role"
                @click="updateMembershipRole(membership)"
              >
                Save role
              </button>
            </div>

            <button
              v-if="canSuspendMembership(membership)"
              type="button"
              class="secondary-button"
              data-test="suspend-membership"
              :disabled="pendingMembershipActionId !== null"
              @click="runMembershipAction(membership, 'suspend')"
            >
              Suspend
            </button>

            <button
              v-if="canReactivateMembership(membership)"
              type="button"
              class="secondary-button"
              data-test="reactivate-membership"
              :disabled="pendingMembershipActionId !== null"
              @click="runMembershipAction(membership, 'reactivate')"
            >
              Reactivate
            </button>

            <button
              v-if="canRevokeMembership(membership)"
              type="button"
              class="danger-button"
              data-test="revoke-membership"
              :disabled="pendingMembershipActionId !== null"
              @click="runMembershipAction(membership, 'revoke')"
            >
              Remove
            </button>
          </div>
        </li>
      </ul>
    </section>
  </section>
</template>

<script>
import { createRestaurantMembership, getRestaurant, getRestaurantMemberships, reactivateRestaurantMembership, revokeRestaurantMembership, suspendRestaurantMembership, updateRestaurantMembershipRole } from '../services/api.js';
import { authStore } from '../stores/auth.js';

const MEMBERSHIP_ROLES = new Set([
  'owner',
  'administrator',
  'staff',
]);

const MEMBERSHIP_STATUSES = new Set([
  'pending',
  'active',
  'suspended',
  'revoked',
]);

function normalizeMemberships(value, restaurantId) {
  if (!Array.isArray(value)) {
    return null;
  }

  const normalized = [];

  for (const membership of value) {
    if (
      !membership ||
      membership.restaurant_id !== restaurantId ||
      typeof membership.id !== 'string' ||
      membership.id.length === 0 ||
      !MEMBERSHIP_ROLES.has(membership.role) ||
      !MEMBERSHIP_STATUSES.has(membership.status) ||
      !membership.user ||
      typeof membership.user.name !== 'string' ||
      typeof membership.user.email !== 'string'
    ) {
      return null;
    }

    normalized.push({
      id: membership.id,
      restaurantId: membership.restaurant_id,
      name: membership.user.name,
      email: membership.user.email,
      role: membership.role,
      roleDraft: membership.role,
      status: membership.status,
    });
  }

  return normalized;
}

export default {
  name: 'RestaurantStaffView',

  props: {
    id: {
      type: String,
      required: true,
    },
  },

  data() {
    return {
      status: 'loading',
      restaurantName: '',
      restaurantRole: null,
      restaurantStatus: null,
      memberships: [],
      errorMessage: null,
      loadRequestSequence: 0,
      newMemberEmail: '',
      newMemberRole: 'staff',
      isSubmittingMember: false,
      addMemberRequestSequence: 0,
      formError: null,
      successMessage: null,
      actionMessage: null,
      actionError: null,
      pendingMembershipActionId: null,
      membershipActionSequence: 0,
    };
  },

  computed: {
    canManageStaff() {
      return (
        this.restaurantStatus === 'active' &&
        ['owner', 'administrator'].includes(this.restaurantRole) &&
        this.status === 'success'
      );
    },

    canAddStaff() {
      return this.canManageStaff;
    },

    canAddAdministrator() {
      return (
        this.canManageStaff &&
        this.restaurantRole === 'owner'
      );
    },
  },
  watch: {
    id: {
      immediate: true,
      handler() {
        this.loadStaff();
      },
    },
  },

  beforeUnmount() {
    this.loadRequestSequence += 1;
    this.addMemberRequestSequence += 1;
    this.membershipActionSequence += 1;
  },

  methods: {
    canChangeMembershipRole(membership) {
      return (
        this.canManageStaff &&
        this.restaurantRole === 'owner' &&
        membership?.restaurantId === this.id &&
        membership.role !== 'owner' &&
        membership.status === 'active'
      );
    },

    canSuspendMembership(membership) {
      const permittedTarget =
        this.restaurantRole === 'owner' ||
        (
          this.restaurantRole === 'administrator' &&
          membership?.role === 'staff'
        );

      return (
        this.canManageStaff &&
        permittedTarget &&
        membership?.restaurantId === this.id &&
        membership.role !== 'owner' &&
        membership.status === 'active'
      );
    },

    canReactivateMembership(membership) {
      const permittedTarget =
        this.restaurantRole === 'owner' ||
        (
          this.restaurantRole === 'administrator' &&
          membership?.role === 'staff'
        );

      return (
        this.canManageStaff &&
        permittedTarget &&
        membership?.restaurantId === this.id &&
        membership.role !== 'owner' &&
        ['suspended', 'revoked'].includes(membership.status)
      );
    },

    canRevokeMembership(membership) {
      const permittedTarget =
        this.restaurantRole === 'owner' ||
        (
          this.restaurantRole === 'administrator' &&
          membership?.role === 'staff'
        );

      return (
        this.canManageStaff &&
        permittedTarget &&
        membership?.restaurantId === this.id &&
        membership.role !== 'owner' &&
        ['active', 'suspended'].includes(membership.status)
      );
    },
    async updateMembershipRole(membership) {
      if (!this.canChangeMembershipRole(membership)) return;

      const role = membership.roleDraft;
      if (
        !["staff", "administrator"].includes(role) ||
        (role === "administrator" && this.restaurantRole !== "owner")
      ) {
        this.actionError = "That role assignment is not permitted.";
        this.actionMessage = null;
        return;
      }

      if (role === membership.role) return;
      await this.performMembershipMutation(membership, "update-role", role);
    },

    async runMembershipAction(membership, action) {
      const permitted =
        (action === "suspend" && this.canSuspendMembership(membership)) ||
        (action === "reactivate" && this.canReactivateMembership(membership)) ||
        (action === "revoke" && this.canRevokeMembership(membership));

      if (!permitted || this.pendingMembershipActionId !== null) return;

      if (action === "revoke") {
        const confirmed = window.confirm(
          `Remove ${membership.name} from this restaurant? This revokes their membership.`,
        );
        if (!confirmed) return;
      }

      await this.performMembershipMutation(membership, action);
    },

    async performMembershipMutation(membership, action, role = null) {
      if (this.pendingMembershipActionId !== null) return;

      const requestedId = this.id;
      const membershipId = membership?.id;
      const requestSequence = ++this.membershipActionSequence;
      const csrfToken = authStore.state?.csrfToken;

      this.actionError = null;
      this.actionMessage = null;

      if (
        membership?.restaurantId !== requestedId ||
        typeof membershipId !== "string" ||
        membershipId.length === 0
      ) {
        this.actionError = "The selected membership could not be verified.";
        return;
      }

      if (typeof csrfToken !== "string" || !/^[a-f0-9]{64}$/i.test(csrfToken)) {
        this.actionError = "Your session could not be verified. Refresh the page and sign in again.";
        return;
      }

      this.pendingMembershipActionId = membershipId;

      try {
        try {
          if (action === "update-role") {
            await updateRestaurantMembershipRole({ restaurantId: requestedId, membershipId, role, csrfToken });
          } else if (action === "suspend") {
            await suspendRestaurantMembership({ restaurantId: requestedId, membershipId, csrfToken });
          } else if (action === "reactivate") {
            await reactivateRestaurantMembership({ restaurantId: requestedId, membershipId, csrfToken });
          } else if (action === "revoke") {
            await revokeRestaurantMembership({ restaurantId: requestedId, membershipId, csrfToken });
          } else {
            return;
          }
        } catch (error) {
          if (requestedId !== this.id || requestSequence !== this.membershipActionSequence) return;

          const redirectPath = this.$route?.fullPath || `/restaurants/${encodeURIComponent(requestedId)}/staff`;
          if (await this.redirectIfUnauthenticated(error, redirectPath)) return;

          const status = error?.status ?? error?.statusCode;
          if (status === 403) {
            this.actionError = "Your permission to manage this membership has changed. Reload the directory.";
          } else if (status === 404) {
            this.actionError = "This membership could not be found. Reload the directory.";
          } else if (status === 409 || error?.code === "CONFLICT") {
            this.actionError = "This membership has changed. Reload the directory and try again.";
          } else if (error?.code === "NETWORK_ERROR") {
            this.actionError = "Unable to reach the server. Check your connection and try again.";
          } else {
            this.actionError = "The membership change could not be completed. Please try again.";
          }
          return;
        }

        if (requestedId !== this.id || requestSequence !== this.membershipActionSequence) return;

        let result;
        try {
          result = await getRestaurantMemberships(requestedId);
        } catch (refreshError) {
          if (requestedId !== this.id || requestSequence !== this.membershipActionSequence) return;
          const redirectPath = this.$route?.fullPath || `/restaurants/${encodeURIComponent(requestedId)}/staff`;
          if (await this.redirectIfUnauthenticated(refreshError, redirectPath)) return;
          this.actionMessage = "The membership change succeeded, but the roster could not be refreshed. Reload the page.";
          return;
        }

        if (requestedId !== this.id || requestSequence !== this.membershipActionSequence) return;

        const memberships = normalizeMemberships(result?.data?.memberships, requestedId);
        if (
          memberships === null ||
          (this.restaurantRole === "administrator" && memberships.some((item) => item.role !== "staff"))
        ) {
          this.actionMessage = "The membership change succeeded, but the refreshed roster could not be verified. Reload the page.";
          return;
        }

        this.memberships = memberships;
        const messages = {
          "update-role": "Membership role updated successfully.",
          suspend: "Membership suspended successfully.",
          reactivate: "Membership reactivated successfully.",
          revoke: "Membership removed successfully.",
        };
        this.actionMessage = messages[action];
      } finally {
        if (requestedId === this.id && requestSequence === this.membershipActionSequence) {
          this.pendingMembershipActionId = null;
        }
      }
    },

    async addStaff() {
      if (!this.canAddStaff || this.isSubmittingMember) {
        return;
      }

      const requestedId = this.id;
      const requestSequence = ++this.addMemberRequestSequence;
      const email = this.newMemberEmail.trim();
      const role = this.newMemberRole;
      const csrfToken = authStore.state?.csrfToken;

      this.formError = null;
      this.successMessage = null;

      if (!email || email.length > 254 || /\s/.test(email) || !email.includes('@')) {
        this.formError = 'Enter a valid registered email address.';
        return;
      }

      if (
        !['staff', 'administrator'].includes(role) ||
        (role === 'administrator' && !this.canAddAdministrator)
      ) {
        this.formError = 'Your restaurant role does not permit that membership assignment.';
        return;
      }

      if (typeof csrfToken !== 'string' || !/^[a-f0-9]{64}$/i.test(csrfToken)) {
        this.formError = 'Your session could not be verified. Refresh the page and sign in again.';
        return;
      }

      this.isSubmittingMember = true;

      try {
        await createRestaurantMembership({
          restaurantId: requestedId,
          email,
          role,
          csrfToken,
        });

        if (
          requestedId !== this.id ||
          requestSequence !== this.addMemberRequestSequence
        ) {
          return;
        }

        this.newMemberEmail = '';
        this.newMemberRole = 'staff';

        let membershipsResult;

        try {
          membershipsResult = await getRestaurantMemberships(requestedId);
        } catch (refreshError) {
          if (
            requestedId !== this.id ||
            requestSequence !== this.addMemberRequestSequence
          ) {
            return;
          }

          const redirectPath =
            this.$route?.fullPath ||
            `/restaurants/${encodeURIComponent(requestedId)}/staff`;

          if (await this.redirectIfUnauthenticated(refreshError, redirectPath)) {
            return;
          }

          this.successMessage = 'Member added, but the directory could not be refreshed. Reload the page to see the latest roster.';
          return;
        }

        if (
          requestedId !== this.id ||
          requestSequence !== this.addMemberRequestSequence
        ) {
          return;
        }

        const memberships = normalizeMemberships(
          membershipsResult?.data?.memberships,
          requestedId,
        );

        if (
          memberships === null ||
          (
            this.restaurantRole === 'administrator' &&
            memberships.some((membership) => membership.role !== 'staff')
          )
        ) {
          this.successMessage = 'Member added, but the refreshed directory could not be verified. Reload the page to see the latest roster.';
          return;
        }

        this.memberships = memberships;
        this.successMessage = 'Member added successfully.';
      } catch (error) {
        if (
          requestedId !== this.id ||
          requestSequence !== this.addMemberRequestSequence
        ) {
          return;
        }

        const redirectPath =
          this.$route?.fullPath ||
          `/restaurants/${encodeURIComponent(requestedId)}/staff`;

        if (await this.redirectIfUnauthenticated(error, redirectPath)) {
          return;
        }

        const status = error?.status ?? error?.statusCode;

        if (status === 409 || error?.code === 'CONFLICT') {
          this.formError = 'This user already has a membership in this restaurant. Check the roster and reactivate their existing membership if necessary.';
        } else if (status === 404 || error?.code === 'USER_NOT_FOUND') {
          this.formError = 'The account could not be added. Check that the user is registered and that the restaurant is available.';
        } else if (status === 403) {
          this.formError = 'Your permission to add this member has changed. Reload the staff directory.';
        } else if (error?.code === 'NETWORK_ERROR') {
          this.formError = 'Unable to reach the server. Check your connection and try again.';
        } else {
          this.formError = 'The member could not be added. Please try again.';
        }
      } finally {
        if (
          requestedId === this.id &&
          requestSequence === this.addMemberRequestSequence
        ) {
          this.isSubmittingMember = false;
        }
      }
    },

    formatLabel(value) {
      return value
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (character) => character.toUpperCase());
    },

    getSafeLoadError(error) {
      if (error?.code === 'NETWORK_ERROR') {
        return 'Unable to reach the server. Check your connection and try again.';
      }

      return 'The restaurant team could not be loaded right now. Please try again.';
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

    async loadStaff() {
      this.addMemberRequestSequence += 1;
      this.isSubmittingMember = false;
      this.membershipActionSequence += 1;
      this.pendingMembershipActionId = null;
      this.actionError = null;
      this.actionMessage = null;
      const requestedId = this.id;
      const requestSequence = ++this.loadRequestSequence;

      this.status = 'loading';
      this.restaurantName = '';
      this.restaurantRole = null;
      this.restaurantStatus = null;
      this.memberships = [];
      this.errorMessage = null;

      try {
        const [restaurantResult, membershipsResult] = await Promise.all([
          getRestaurant(requestedId),
          getRestaurantMemberships(requestedId),
        ]);

        if (
          requestSequence !== this.loadRequestSequence ||
          requestedId !== this.id
        ) {
          return;
        }

        const restaurant = restaurantResult?.data?.restaurant;
        const memberships = normalizeMemberships(
          membershipsResult?.data?.memberships,
          requestedId,
        );

        if (
          !restaurant ||
          restaurant.id !== requestedId ||
          typeof restaurant.name !== 'string' ||
          !['owner', 'administrator', 'staff'].includes(
            restaurant.membership_role,
          ) ||
          typeof restaurant.status !== 'string' ||
          memberships === null
        ) {
          this.status = 'error';
          this.errorMessage =
            'The server returned an unexpected staff directory response. Please try again.';
          return;
        }

        if (
          restaurant.status !== 'active' ||
          restaurant.membership_role === 'staff'
        ) {
          this.status = 'not-found';
          return;
        }

        if (
          restaurant.membership_role === 'administrator' &&
          memberships.some((membership) => membership.role !== 'staff')
        ) {
          this.status = 'error';
          this.errorMessage =
            'The staff directory response could not be verified. Please try again.';
          return;
        }

        this.restaurantName = restaurant.name;
        this.restaurantRole = restaurant.membership_role;
        this.restaurantStatus = restaurant.status;
        this.memberships = memberships;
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
          `/restaurants/${encodeURIComponent(requestedId)}/staff`;

        if (
          await this.redirectIfUnauthenticated(error, redirectPath)
        ) {
          return;
        }

        if (
          error?.status === 404 ||
          error?.code === 'RESTAURANT_NOT_FOUND' ||
          error?.code === 'MEMBERSHIP_NOT_FOUND'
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
.restaurant-staff-page {
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  color: #263238;
}

.staff-heading {
  margin-bottom: 28px;
}

.back-link {
  display: inline-block;
  margin-bottom: 24px;
  color: #1d4ed8;
  font-size: 14px;
  font-weight: 600;
}

.back-link:focus-visible {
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

.staff-heading h1 {
  margin: 0;
  color: #1f2937;
  font-size: 28px;
}

.staff-description {
  margin: 10px 0 0;
  color: #64748b;
  line-height: 1.6;
}

.staff-state,
.staff-directory {
  padding: 28px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
}

.staff-state {
  text-align: center;
  color: #475569;
}

.staff-state h2 {
  margin-top: 0;
  color: #1f2937;
}

.error-state {
  border-color: #fecaca;
  color: #991b1b;
}

.loading-indicator {
  display: inline-block;
  width: 26px;
  height: 26px;
  margin-bottom: 12px;
  border: 3px solid #dbeafe;
  border-top-color: #1d4ed8;
  border-radius: 50%;
  animation: staff-spin 0.8s linear infinite;
}

.directory-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.directory-heading h2 {
  margin: 0;
  color: #1f2937;
  font-size: 20px;
}

.directory-heading p {
  margin: 6px 0 0;
  color: #64748b;
  font-size: 14px;
}

.staff-empty-state {
  padding: 30px 16px;
  color: #64748b;
  text-align: center;
}

.membership-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.membership-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
  padding: 18px;
  border: 1px solid #e5e7eb;
  border-radius: 9px;
}

.member-identity {
  min-width: 0;
}

.member-identity h3 {
  margin: 0 0 5px;
  color: #1f2937;
  font-size: 16px;
}

.member-identity p {
  margin: 0;
  color: #64748b;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.membership-details {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin: 0;
}

.membership-details > div {
  display: grid;
  gap: 5px;
}

.membership-details dt {
  color: #64748b;
  font-size: 12px;
}

.membership-details dd {
  margin: 0;
  color: #334155;
  font-size: 14px;
  font-weight: 600;
}

.status-active {
  color: #166534 !important;
}

.status-suspended,
.status-pending {
  color: #92400e !important;
}

.status-revoked {
  color: #991b1b !important;
}

.primary-button {
  min-height: 40px;
  padding: 9px 15px;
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

.primary-button:focus-visible {
  outline: 3px solid #93c5fd;
  outline-offset: 3px;
}

  .membership-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    width: 100%;
    margin-top: 12px;
  }

  .membership-role-editor {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .membership-role-editor label {
    color: #475569;
    font-size: 13px;
    font-weight: 600;
  }

  .membership-role-editor select {
    min-height: 36px;
    padding: 6px 9px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    color: #334155;
    font: inherit;
    font-size: 13px;
  }

  .secondary-button,
  .danger-button {
    min-height: 36px;
    padding: 7px 11px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    color: #334155;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .secondary-button:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .danger-button {
    border-color: #fecaca;
    color: #b91c1c;
  }

  .danger-button:hover:not(:disabled) {
    background: #fef2f2;
  }

  .secondary-button:focus-visible,
  .danger-button:focus-visible,
  .membership-role-editor select:focus-visible {
    outline: 3px solid #93c5fd;
    outline-offset: 2px;
  }

  .secondary-button:disabled,
  .danger-button:disabled,
  .membership-role-editor select:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .membership-feedback {
    margin: 10px 0;
    font-size: 14px;
  }

  .membership-feedback--error {
    color: #b42318;
  }

  .membership-feedback--success {
    color: #166534;
  }

@keyframes staff-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 600px) {
  .staff-state,
  .staff-directory {
    padding: 20px 16px;
  }

  .membership-card {
    align-items: flex-start;
    flex-direction: column;
  }

  .membership-details {
    width: 100%;
    justify-content: space-between;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loading-indicator {
    animation-duration: 2s;
  }
}
</style>
