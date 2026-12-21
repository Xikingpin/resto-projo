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
            to="/users"
            class="nav-link"
          > Users </RouterLink>
        </nav>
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

export default {
  name: "AppLayout",
  components: {
    RouterLink,
    RouterView,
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
