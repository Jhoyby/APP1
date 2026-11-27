import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // L'initialisation NestJS + seed Argon2id peut dépasser 10 s (hook beforeAll).
    hookTimeout: 60000,
    testTimeout: 30000,
    // L'API e2e importe les fichiers compilés dans dist/.
    include: ['test/**/*.test.ts'],
  },
});
