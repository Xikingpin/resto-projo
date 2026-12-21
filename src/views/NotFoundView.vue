<template>
  <main class="not-found">
    <h1>404</h1>
    <h2>Page Not Found</h2>
    <p>The page you are looking for does not exist.</p>

    <RouterLink to="/dashboard"> Return to Dashboard </RouterLink>
  </main>
</template>

<script>
import { RouterLink } from "vue-router";

export default {
  name: "NotFoundView",
  components: {
    RouterLink,
  },
};
</script>

<style scoped>
.not-found {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 24px;
}

.not-found h1 {
  font-size: 64px;
  margin-bottom: 8px;
}

.not-found a {
  margin-top: 20px;
}
</style>
