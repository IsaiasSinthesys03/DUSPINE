import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// M4 – Tablero y regla de riesgo (docs/modulos/M4_TABLERO_Y_RIESGO.md §5).
// De SOLO LECTURA sobre los datos de la demo ya cargados (2 CSV y 25 documentos):
// no carga, no reinicia y no modifica datos. Solo genera registros de métricas al recargar.
test.describe.configure({ mode: 'serial' })

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

test('gerente: B en rojo arriba, C y A en verde, desviaciones 21.0, 6.0 y 3.0', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  const rows = page.locator('[data-testid^="risk-row-"]')
  await expect(rows).toHaveCount(3)
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([
    'risk-row-B',
    'risk-row-C',
    'risk-row-A',
  ])
  await expect(page.getByTestId('risk-row-B')).toHaveAttribute('data-status', 'riesgo')
  await expect(page.getByTestId('risk-row-B')).toContainText('En riesgo')
  await expect(page.getByTestId('risk-row-B')).toHaveClass(/bg-red-50/)
  for (const code of ['A', 'C']) {
    await expect(page.getByTestId(`risk-row-${code}`)).toHaveAttribute('data-status', 'en_plan')
    await expect(page.getByTestId(`risk-row-${code}`)).toContainText('En plan')
  }
  await expect(page.getByTestId('deviation-B')).toHaveText('−21.0 pts')
  await expect(page.getByTestId('deviation-C')).toHaveText('−6.0 pts')
  await expect(page.getByTestId('deviation-A')).toHaveText('−3.0 pts')
  await expect(page.getByTestId('risk-row-B')).toContainText('14 (7 críticas)')
  await expect(page.getByText('Obras en riesgo')).toBeVisible()
  await expect(page.getByText('1 de 3')).toBeVisible()
})

test('10 recargas: "Regla de riesgo" < 200 ms en todas', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  const times: number[] = []
  for (let i = 0; i < 10; i++) {
    await page.reload()
    const text = (await page.getByTestId('risk-ms').textContent())!
    const ms = Number(text.replace(/[^\d.]/g, ''))
    times.push(ms)
    expect(ms).toBeLessThan(200)
    await expect(page.getByTestId('risk-timing')).toContainText('< 200 ms ✔')
  }
  if (process.env.RISK_OUT) writeFileSync(process.env.RISK_OUT, JSON.stringify({ risk_rule_ms: times, fin: new Date().toISOString() }))
})

test('detalle de B: gráfica con franja desde la semana 7, programa e incidencias', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  await page.getByRole('link', { name: /^B · / }).click()
  await expect(page).toHaveURL(/\/dashboard\/obras\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: /B · Puente vehicular Periférico km 12/ })).toBeVisible()
  const chart = page.getByTestId('progress-chart')
  await expect(chart).toHaveAttribute('data-over-threshold', '7-12')
  await expect(chart.locator('.recharts-reference-area')).toHaveCount(1)
  await expect(chart.locator('.recharts-line')).toHaveCount(2)
  await expect(page.getByTestId('schedule-table').locator('tbody tr')).toHaveCount(12)
  await expect(page.getByTestId('incidents-table').locator('tbody tr')).toHaveCount(22)
  await expect(page.getByText('Cambio de profundidad de pilas en estribo oriente')).toBeVisible()
  await page.getByLabel('Filtrar por estado').selectOption('CLOSED')
  await expect(page.getByTestId('incidents-table').locator('tbody tr')).toHaveCount(8)
  await expect(page.getByRole('link', { name: 'Preguntar al asistente sobre esta obra' })).toHaveAttribute(
    'href',
    /\/dashboard\/asistente\?obra=/
  )
})

test('cabo: ve el tablero pero no los accesos de carga', async ({ page }) => {
  await login(page, 'cabo@duspine.test')
  await expect(page.locator('[data-testid^="risk-row-"]')).toHaveCount(3)
  await expect(page.getByTestId('risk-row-B')).toContainText('En riesgo')
  const menu = page.locator('[data-sidebar="content"]')
  await expect(menu.getByRole('link', { name: 'Carga de datos' })).toHaveCount(0)
  await expect(menu.getByRole('link', { name: 'Documentos' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ir a Carga de datos' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Cargar|Subir|Reiniciar|Procesar/ })).toHaveCount(0)
  // Puede ver el detalle de una obra
  await page.getByRole('link', { name: /^B · / }).click()
  await expect(page.getByTestId('progress-chart')).toBeVisible()
})
