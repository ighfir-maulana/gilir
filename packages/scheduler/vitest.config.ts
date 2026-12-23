import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Simulasi panjang bisa melewati 5 detik bawaan di mesin CI yang lambat.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
