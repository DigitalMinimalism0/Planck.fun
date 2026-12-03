import { defineConfig } from 'vitest/config';

// SLH signing and argon2 are slow on purpose.
export default defineConfig({ test: { testTimeout: 180_000, hookTimeout: 180_000, include: ['test/**/*.test.ts'] } });
