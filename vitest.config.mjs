import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.mjs';

export default defineConfig(async (configEnv) => {
  const resolvedViteConfig =
    typeof viteConfig === 'function'
      ? await viteConfig(configEnv)
      : viteConfig;

  return mergeConfig(resolvedViteConfig, {
    test: {
      environment: 'happy-dom',
      include: ['tests/**/*.test.js'],

      coverage: {
        provider: 'v8',
        include: ['src/**/*.{js,vue}'],
        reporter: ['text', 'html', 'lcov', 'json-summary'],
        reportsDirectory: './coverage',
        clean: true,
      },
    },
  });
});