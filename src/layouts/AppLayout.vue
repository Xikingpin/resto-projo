<template>
  <div class="app-shell">
    <!-- Application header -->
    <header class="app-header">
      <div class="header-inner">
        <RouterLink
          to="/dashboard"
          class="brand"
        >
          <span class="brand-mark">RP</span>
          <span class="brand-name">Resto Pro</span>
        </RouterLink>

        <!-- Primary navigation -->
        <nav
          class="primary-nav"
          aria-label="Primary navigation"
        >
          <RouterLink
            to="/dashboard"
            class="nav-link"
          > Dashboard </RouterLink>

          <RouterLink
            to="/restaurants"
            class="nav-link"
          > Restaurants </RouterLink>

          <RouterLink
            to="/profile"
            class="nav-link"
          > Profile </RouterLink>
        </nav>
        <div
          v-if="authState.user"
          class="header-actions"
        >
          <span
            class="current-user"
            data-test="current-user"
          >{{ authState.user.name }}</span>

          <button
            class="logout-button"
            data-test="logout"
            type="button"
            :disabled="authState.isLoggingOut"
            @click="signOut"
          >
            {{ authState.isLoggingOut ? 'Signing out...' : 'Sign out' }}
          </button>

          <p
            v-if="authState.error"
            class="logout-error"
            role="alert"
          >
            {{ authState.error }}
          </p>
        </div>
      </div>
    </header>

    <!-- Current page appears here -->
    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>

<script>
import { RouterLink, RouterView } from "vue-router";
import { authStore } from "../stores/auth.js";

export default {
  name: "AppLayout",

  components: {
    RouterLink,
    RouterView,
  },

  data() {
    return {
      authState: authStore.state,
    };
  },

  methods: {
    async signOut() {
      if (this.authState.isLoggingOut) {
        return;
      }

      try {
        await authStore.logout();
      } catch {
        // Keep the current page and authenticated state.
        // The authentication store exposes a safe error message.
        return;
      }

      await this.$router.replace({
        name: "login",
        query: {
          loggedOut: "1",
        },
      });
    },
  },
};
</script>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-header {
  background-color: #ffffff;
  border-bottom: 1px solid #e5e7eb;
}

.header-inner {
  max-width: 1120px;
  min-height: 72px;
  margin: 0 auto;
  padding: 0 20px;

  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;

  text-decoration: none;
  color: #1f2937;
  font-weight: 700;
  font-size: 20px;
}

.brand-mark {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;

  border-radius: 9px;
  background-color: #1d4ed8;
  color: #ffffff;
  font-size: 13px;
}

.primary-nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.nav-link {
  padding: 10px 14px;
  border-radius: 7px;

  text-decoration: none;
  color: #4b5563;
  font-size: 14px;
  font-weight: 500;
  transition: background-color 0.2s, color 0.2s;
}

.nav-link:hover {
  background-color: #f3f4f6;
  color: #1d4ed8;
}

.nav-link.router-link-exact-active {
  background-color: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}

.header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.current-user {
  color: #374151;
  font-size: 14px;
  font-weight: 500;
}

.logout-button {
  padding: 9px 13px;
  border: 0;
  border-radius: 6px;
  background-color: #1d4ed8;
  color: #ffffff;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.logout-button:hover:not(:disabled) {
  background-color: #1e40af;
}

.logout-button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.logout-error {
  flex-basis: 100%;
  margin: 0;
  color: #b91c1c;
  font-size: 13px;
}
.app-main {
  width: 100%;
  max-width: 1120px;
  margin: 32px auto;
  padding: 0 20px;
  flex: 1;
}

@media (max-width: 600px) {
  .header-inner {
    padding: 16px 20px;
    flex-direction: column;
    align-items: flex-start;
  }

  .header-actions {
    width: 100%;
    justify-content: space-between;
  }
  .primary-nav {
    width: 100%;
    gap: 4px;
    flex-wrap: wrap;
  }

  .nav-link {
    padding: 9px 12px;
  }

  .app-main {
    margin-top: 20px;
  }
}
</style>
