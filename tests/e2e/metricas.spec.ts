import { expect, test, type Page } from '@playwright/test'

// M6 – Métricas (docs/modulos/M6_METRICAS.md §5). Solo lectura: usa los registros existentes de ai_usage_logs.
const PASSWORD = 'Duspine2026!'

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
