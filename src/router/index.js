import { createRouter, createWebHistory } from 'vue-router';

import { authStore } from '../stores/auth.js';

const routes = [
  {
    path: '/',
    component: () => import('../layouts/AppLayout.vue'),
    meta: {
      requiresAuth: true,
    },

    children: [
      {
        path: '',
        redirect: { name: 'dashboard' },
      },
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('../views/DashboardView.vue'),
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('../components/UserProfile.vue'),
      },
      {
        path: 'restaurants',
        name: 'restaurants',
        component: () => import('../views/RestaurantsView.vue'),
      },
      {
        path: 'restaurants/:id',
        name: 'restaurant-details',
        component: () => import('../views/RestaurantDetailsView.vue'),
        props: true,
      },
      {
        path: 'restaurants/:id/staff',
        name: 'restaurant-staff',
        component: () => import('../views/RestaurantStaffView.vue'),
        props: true,
      },
      {
        path: 'users',
        redirect: (to) => ({
          name: 'profile',
          query: to.query,
          hash: to.hash,
        }),
      },
    ],
  },

  {
    path: '/login',
    name: 'login',
    component: () => import('../components/Login.vue'),
    meta: {
      guestOnly: true,
    },
  },

  {
    path: '/signup',
    name: 'signup',
    component: () => import('../components/SignUp.vue'),
    meta: {
      guestOnly: true,
    },
  },

  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
});

router.beforeEach(async (to) => {
  // The application begins with status "unknown". Restore the
  // server-side session before allowing the initial route to load.
  if (
    authStore.state.status === 'unknown' ||
    authStore.state.status === 'loading'
  ) {
    try {
      await authStore.initialize();
    } catch {
      // Fail closed. The store records a safe error state.
    }
  }

  const authenticated = authStore.isAuthenticated;
  const sessionUnavailable = authStore.state.status === 'error';

  if (to.meta.requiresAuth && !authenticated) {
    return {
      name: 'login',
      query: {
        redirect: to.fullPath,
        ...(sessionUnavailable ? { sessionError: '1' } : {}),
      },
      replace: true,
    };
  }

  if (to.meta.guestOnly && authenticated) {
    return {
      name: 'dashboard',
      replace: true,
    };
  }

  return true;
});

export default router;
