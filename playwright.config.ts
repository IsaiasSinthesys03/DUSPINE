import { defineConfig } from '@playwright/test'

// Flujo de la demo contra el panel local. Usa Microsoft Edge instalado en Windows
// (canal "msedge"), así no hace falta descargar navegadores de Playwright.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge',
    locale: 'es-MX',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  // Orden por dependencias: "datos" reinicia la base y deja la demo cargada; "lectura" solo lee
  // esos datos; "demo" corre al final, reinicia y deja la demo completa con ai_usage_logs de su corrida.
  // Para correr un archivo suelto sin sus dependencias: `npx playwright test archivo.spec.ts --no-deps`.
  projects: [
    { name: 'datos', testMatch: /(carga|documentos)\.spec\.ts$/ },
    { name: 'lectura', testMatch: /(acceso|tablero|asistente|metricas|red)\.spec\.ts$/, dependencies: ['datos'] },
    // Operación (Fases 11–16): usan datos temporales que borran al terminar
    { name: 'operacion', testMatch: /(obras|incidencias|fotos|avance|usuarios)\.spec\.ts$/, dependencies: ['lectura'] },
    { name: 'demo', testMatch: /demo\.spec\.ts$/, dependencies: ['operacion'] },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
