import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: process.env.SCRATCH ? ['tests/scratch/**/*.test.ts'] : ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120000,
    hookTimeout: 60000,
  },
});
