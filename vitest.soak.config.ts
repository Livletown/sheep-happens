import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/soak/**/*.test.ts'],
    environment: 'node',
    testTimeout: 1_800_000,
    fileParallelism: false,
  },
});
