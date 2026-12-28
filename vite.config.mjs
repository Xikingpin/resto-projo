import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

// Vue SFC styles are injected as style elements during Vite development.
// Inline style attributes remain blocked. Only the local Vite HMR sockets
// used by the supported development and E2E ports are permitted.
const developmentContentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "style-src-elem 'self' 'unsafe-inline'",
  "style-src-attr 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws://localhost:5173 ws://127.0.0.1:5173 ws://localhost:5174 ws://127.0.0.1:5174",
].join('; ');

// Preview serves the built application, so development-only HMR and
// dynamically injected Vue styles are not permitted.
const previewContentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "style-src-elem 'self'",
  "style-src-attr 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
].join('; ');

const developmentSecurityHeaders = Object.freeze({
  'Content-Security-Policy': developmentContentSecurityPolicy,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
});

const previewSecurityHeaders = Object.freeze({
  'Content-Security-Policy': previewContentSecurityPolicy,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const proxyTarget =
    env.API_PROXY_TARGET || 'http://127.0.0.1:5000';

  return {
    plugins: [vue()],

    server: {
      headers: developmentSecurityHeaders,

      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },

    preview: {
      headers: previewSecurityHeaders,
    },
  };
});
