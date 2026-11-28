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
    // Límite por prueba más amplio que el de Vitest (5 s): con el CPU ocupado (p. ej. npm run build en
    // paralelo) las pruebas que importan módulos dinámicamente pueden tardar más sin estar mal
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/features/**', 'src/lib/**'],
    },
  },
})
