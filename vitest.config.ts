import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // The on-disk module cache intermittently broke the first run after code changes
    // ("Cannot read properties of undefined (reading 'config')" in every file). The suite is small: run without it.
    fsModuleCache: false,
  },
});
