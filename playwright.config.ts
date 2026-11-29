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
    // Compila todas las rutas antes de empezar (ver tests/e2e/calentar.spec.ts)
    { name: 'calentar', testMatch: /calentar\.spec\.ts$/ },
    { name: 'datos', testMatch: /(carga|documentos)\.spec\.ts$/, dependencies: ['calentar'] },
    { name: 'lectura', testMatch: /(acceso|tablero|asistente|metricas|red)\.spec\.ts$/, dependencies: ['datos'] },
    // Operación (Fases 11–16): usan datos temporales que borran al terminar
    { name: 'operacion', testMatch: /(obras|incidencias|fotos|avance|usuarios|tiempo-real)\.spec\.ts$/, dependencies: ['lectura'] },
    { name: 'demo', testMatch: /demo\.spec\.ts$/, dependencies: ['operacion'] },
  ],
  // Por omisión, modo producción (como se presenta la demo): compila y arranca `npm start`.
  // E2E_SERVER=dev usa `npm run dev`. Si ya hay un servidor en :3000, se reutiliza tal cual.
  webServer: {
    command: process.env.E2E_SERVER === 'dev' ? 'npm run dev' : 'npm run build && npm run start',
    url: 'http://localhost:3000/login',
    reuseExistingServer: true,
    timeout: 300_000,
  },
})
