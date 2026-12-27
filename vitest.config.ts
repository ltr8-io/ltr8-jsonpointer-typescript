import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // A file of the hub's suite is one test, asked of every read of a format: on a loaded machine
    // it takes longer than the default 5 seconds.
    testTimeout: 60_000,
  },
});
