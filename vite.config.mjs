import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const proxyTarget =
    env.API_PROXY_TARGET || 'http://127.0.0.1:5000';

  return {
    plugins: [vue()],

    server: {
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },

    test: {
      environment: 'happy-dom',
      include: ['tests/**/*.test.js'],
    },
  };
});