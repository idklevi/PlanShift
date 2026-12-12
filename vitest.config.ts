import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'tests/gateway/**/*.test.mjs',
      'tests/qa/benchmark-2.5.test.ts',
      'tests/qa/probes-*.test.ts',
    ],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: ['default'],
  },
});
