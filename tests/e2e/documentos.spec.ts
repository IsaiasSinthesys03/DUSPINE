import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// M3 – Procesamiento de documentos (docs/modulos/M3_PROCESAMIENTO_DOCUMENTOS.md §5).
// Requiere Ollama encendido con qwen3-embedding:0.6b. Corre contra la base en la nube y
// termina con el estado de la demo: 2 CSV y 25 documentos procesados.
test.describe.configure({ mode: 'serial' })
test.setTimeout(15 * 60_000)

const DOCS_DIR = join('data', 'demo', 'documentos')
const DOCS = readdirSync(DOCS_DIR).sort().map((f) => join(DOCS_DIR, f))
const SCANNED = join('data', 'demo', 'documentos_invalidos', 'ObraC_Escaneado.pdf')
const report: Record<string, unknown> = {}

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('gerente@duspine.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

async function reset(page: Page) {
  await page.goto('/dashboard/carga')
  await page.getByRole('button', { name: 'Reiniciar datos de demostración' }).click()
  await page.getByLabel('Escribe REINICIAR para confirmar').fill('REINICIAR')
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click()
  await expect(page.getByTestId('hito-summary')).toContainText('Documentos: 0 cargados')
}

async function uploadDocs(page: Page, files: string[]) {
  await page.goto('/dashboard/carga')
  const card = page.getByTestId('documents-card')
  await card.locator('input[type=file]').setInputFiles(files)
  await card.getByRole('button', { name: `Subir ${files.length} documentos` }).click()
  await expect(card.getByTestId('result-documentos')).toContainText(
    `Se subieron ${files.length} de ${files.length} documentos.`,
    { timeout: 120_000 }
  )
}

/** Procesa los pendientes desde la UI y devuelve el tiempo total en ms. */
async function processAll(page: Page, expectedTotals: string | RegExp) {
  await page.goto('/dashboard/documentos')
  const button = page.getByRole('button', { name: /^Procesar documentos pendientes \(\d+\)$/ })
  await expect(button).toBeEnabled()
  const t0 = Date.now()
  await button.click()
  await expect(page.getByTestId('documents-totals')).toHaveText(expectedTotals, { timeout: 12 * 60_000 })
  await expect(page.getByRole('button', { name: 'Procesar documentos pendientes (0)' })).toBeVisible()
  return Date.now() - t0
}

async function readTable(page: Page) {
  return page.locator('[data-testid^="doc-"]').evaluateAll((rows) =>
    rows.map((r) => {
      const c = [...r.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '')
      return { archivo: r.getAttribute('data-testid')!.slice(4), obra: c[1], paginas: c[2], fragmentos: c[3], estado: c[4], tiempo: c[5] }
    })
  )
}

const totalsRe = (listos: number, error: number, docs: number) =>
  new RegExp(`^Totales: ${docs} documentos · ${listos} listos · ${error} con error · \\d+ fragmentos$`)

test.beforeEach(async ({ page }) => login(page))

test('PDF escaneado: queda en error con mensaje claro y no detiene a los demás', async ({ page }) => {
  await reset(page)
  await uploadDocs(page, [...DOCS, SCANNED])
  const ms = await processAll(page, totalsRe(25, 1, 26))
  const row = page.getByTestId('doc-ObraC_Escaneado.pdf')
  await expect(row).toContainText('Error')
  await expect(row).toContainText('El PDF no contiene texto seleccionable.')
  // Los documentos que van después del escaneado (orden por nombre) se procesaron
  for (const after of ['ObraC_Reporte_Sem08.pdf', 'ObraC_Reporte_Sem12.pdf']) {
    await expect(page.getByTestId(`doc-${after}`)).toContainText('Listo')
  }
  const totals = (await page.getByTestId('documents-totals').textContent())!
  report.escaneado = { totales: totals, ms_total: ms }

  // "Reintentar" lo vuelve a procesar (y vuelve a quedar en error, como debe)
  await row.getByRole('button', { name: 'Reintentar' }).click()
  await expect(row).toContainText('El PDF no contiene texto seleccionable.')
  await expect(page.getByTestId('documents-totals')).toHaveText(totals)

  // Procesar dos veces el mismo documento no duplica fragmentos: se reemplaza y se reprocesa
  const before = Number(totals.match(/(\d+) fragmentos/)![1])
  await uploadDocs(page, [join(DOCS_DIR, 'ObraB_Reporte_Sem12.pdf')])
  await processAll(page, totalsRe(25, 1, 26))
  const after = Number((await page.getByTestId('documents-totals').textContent())!.match(/(\d+) fragmentos/)![1])
  expect(after).toBe(before)
  report.reproceso = { fragmentos_antes: before, fragmentos_despues: after }
})

test('flujo de la demo: reinicio, 2 CSV, 25 documentos procesados y "✔ Cumple"', async ({ page }) => {
  await reset(page)
  for (const [kind, file, msg] of [
    ['programa', 'programa_obra.csv', 'Se cargaron 36 de 36 filas · 0 errores'],
    ['incidencias', 'incidencias.csv', 'Se cargaron 50 de 50 filas · 0 errores'],
  ] as const) {
    const card = page.getByTestId(`csv-card-${kind}`)
    await card.locator('input[type=file]').setInputFiles(join('data', 'demo', file))
    await card.getByRole('button', { name: /^Cargar \d+ filas válidas$/ }).click()
    await expect(card.getByTestId(`result-${kind}`)).toHaveText(msg)
  }
  await uploadDocs(page, DOCS)
  const ms = await processAll(page, totalsRe(25, 0, 25))
  report.flujo = {
    ms_total: ms,
    totales: await page.getByTestId('documents-totals').textContent(),
    documentos: await readTable(page),
  }

  // ObraB_Reporte_Sem12.pdf: 3 páginas
  await expect(page.getByTestId('doc-ObraB_Reporte_Sem12.pdf')).toContainText('3')

  await page.goto('/dashboard/carga')
  const summary = page.getByTestId('hito-summary')
  await expect(summary).toContainText('✔ Cumple')
  report.resumen = await summary.textContent()
  if (process.env.REPORT_OUT) writeFileSync(process.env.REPORT_OUT, JSON.stringify(report, null, 2))
})
