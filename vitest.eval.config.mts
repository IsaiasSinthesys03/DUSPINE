import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Banco de evaluación del asistente (npm run eval:asistente; docs/08_PLAN_ASISTENTE_V2.md §3).
// Usa el flujo real con Ollama y Supabase, así que va aparte de las unitarias y no corre en `npm run test`.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./tests/unit/empty-module.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/eval/**/*.eval.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 4 * 60 * 60_000,
    hookTimeout: 120_000,
  },
})
