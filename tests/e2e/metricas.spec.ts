import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

// M6 – Métricas (docs/modulos/M6_METRICAS.md §5).
// No depende de asistente.spec.ts ni de OLLAMA_E2E: siembra sus propios registros de vector_search
// con el cliente admin (marcados con metadata.prueba) y los borra al terminar. La regla de riesgo y
// la red se registran solas al abrir el tablero durante el inicio de sesión.
const PASSWORD = 'Duspine2026!'
const ORG = '00000000-0000-0000-0000-000000000001'
const MARK = 'metricas.spec'

process.loadEnvFile('.env.local')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function deleteSeeded() {
  await admin.from('ai_usage_logs').delete().eq('organization_id', ORG).eq('metadata->>prueba', MARK)
}

test.beforeAll(async () => {
  await deleteSeeded()
  const { error } = await admin.from('ai_usage_logs').insert(
    [12.4, 8.1, 20.75].map((ms) => ({
      organization_id: ORG,
      task_type: 'vector_search',
      model: 'pgvector',
      latency_ms: ms,
      success: true,
      metadata: { prueba: MARK },
    }))
  )
  if (error) throw error
})
test.afterAll(deleteSeeded)

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

const menu = (page: Page) => page.locator('[data-sidebar="content"] [data-sidebar="menu-button"]')

test('el residente ve Métricas: tabla, meta solo en regla y búsqueda, red sin meta, costo $0.00 y línea de 200 ms', async ({ page }) => {
  await login(page, 'residente@duspine.test')
  await expect(menu(page).filter({ hasText: 'Métricas' })).toBeVisible()
  await page.goto('/dashboard/metricas?rango=todo')

  const table = page.getByTestId('metrics-table')
  await expect(table.getByRole('columnheader')).toHaveText(['Operación', 'Ejecuciones', 'Promedio', 'Máximo', 'Último', 'Meta'])
  await expect(page.getByTestId('metric-risk_rule').getByTestId('target-badge')).toHaveText('< 200 ms ✔')
  await expect(page.getByTestId('metric-vector_search').getByTestId('target-badge')).toHaveText('< 200 ms ✔')

  const net = page.getByTestId('metric-network_roundtrip')
  await expect(net.getByTestId('target-badge')).toHaveCount(0)
  await expect(net).toContainText('— (sin meta)')
  await expect(net.getByTestId('network-note')).toHaveText('Ida y vuelta a Supabase en la nube; no forma parte de la meta')

  await expect(page.getByTestId('cost-card')).toContainText('$0.00 MXN')
  await expect(page.getByTestId('non-local-alert')).toHaveCount(0)
  const chart = page.getByTestId('latency-chart')
  await expect(chart.locator('.recharts-reference-line')).toHaveCount(1)
  await expect(chart).toContainText('Meta 200 ms')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar CSV' }).click()
  const file = await download
  const bytes = await (await file.createReadStream()).toArray()
  const buf = Buffer.concat(bytes as Buffer[])
  expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  expect(buf.toString('utf8').slice(1).split('\r\n')[0]).toBe('fecha,operación,modelo,ms,éxito,respaldo,usuario')
})

test('el cabo no ve Métricas en el menú y por URL ve "No tienes permiso"', async ({ page }) => {
  await login(page, 'cabo@duspine.test')
  await expect(menu(page).first()).toBeVisible()
  await expect(menu(page).filter({ hasText: 'Métricas' })).toHaveCount(0)
  await page.goto('/dashboard/metricas')
  await expect(page.getByText('No tienes permiso para ver esta sección')).toBeVisible()
  await expect(page.getByTestId('metrics-table')).toHaveCount(0)
})
