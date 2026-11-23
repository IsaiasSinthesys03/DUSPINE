import { defineConfig } from 'vitest/config'

// Pruebas contra la base en la nube (npm run test:db). Se separan de las unitarias.
export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
})
