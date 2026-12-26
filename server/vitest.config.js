import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    env: { BCRYPT_ROUNDS: '4' },
    // All test files share one database, so run them one after another
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
