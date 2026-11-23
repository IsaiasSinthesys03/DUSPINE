import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Pruebas unitarias (npm run test). Las de base de datos usan vitest.db.config.mts
// y las de extremo a extremo, Playwright.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // 'server-only' lanza fuera de React Server Components; en pruebas se reemplaza por un módulo vacío
      'server-only': fileURLToPath(new URL('./tests/unit/empty-module.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/features/**', 'src/lib/**'],
    },
  },
})
