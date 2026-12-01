import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { setFiles } from './helpers/files'

// Flujo completo de la demo (docs/06_PRUEBAS_Y_HITOS.md §2). Requiere Ollama con qwen3:1.7b y
// qwen3-embedding:0.6b. Empieza con "Reiniciar datos de demostración" (que también vacía
// ai_usage_logs) y termina con la demo completa cargada: 36/36, 50/50 y 25 documentos listos.
// En playwright.config.ts corre al final, después de todas las demás pruebas.
test.describe.configure({ mode: 'serial' })
test.setTimeout(25 * 60_000)

const DEMO = join('data', 'demo')
const DOCS_DIR = join(DEMO, 'documentos')
const DOCS = readdirSync(DOCS_DIR).sort().map((f) => join(DOCS_DIR, f))
const report: Record<string, unknown> = { inicio: new Date().toISOString() }

const msOf = (text: string | null) => Number(text!.replace(/[^\d.]/g, ''))

async function ask(page: Page, question: string) {
  await page.getByLabel('Pregunta').fill(question)
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Preguntar' }).click()
  const result = page.getByTestId('assistant-result')
  await expect(result.getByTestId('assistant-answer').or(result.getByTestId('assistant-error'))).toBeVisible({ timeout: 120_000 })
  await expect(page.getByRole('button', { name: 'Preguntar' })).toBeEnabled({ timeout: 120_000 })
  await expect(result.getByTestId('assistant-error')).toHaveCount(0)
  return {
    pregunta: question,
    respuesta: await result.getByTestId('assistant-answer').textContent(),
    fuentes: (await result.getByTestId('assistant-source').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()),
    respaldo: (await result.getByTestId('fallback-badge').count()) > 0,
    searchMs: msOf(await result.getByTestId('search-ms').textContent()),
    msUI: Date.now() - t0,
  }
}

test('demo completa: Hitos 1, 2 y 3', async ({ page }) => {
  // 1. Iniciar sesión como gerente
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('gerente@duspine.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)

  // Precondición: datos de demostración reiniciados (también vacía ai_usage_logs)
  await page.goto('/dashboard/carga')
  await page.getByRole('button', { name: 'Reiniciar datos de demostración' }).click()
  await page.getByLabel('Escribe REINICIAR para confirmar').fill('REINICIAR')
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click()
  const summary = page.getByTestId('hito-summary')
  await expect(summary).toContainText('Semanas de programa: 0/36')
  await expect(summary).toContainText('Documentos: 0 cargados')

  // 2 y 3. Programa e incidencias
  for (const [kind, file, msg] of [
    ['programa', 'programa_obra.csv', 'Se cargaron 36 de 36 filas · 0 errores'],
    ['incidencias', 'incidencias.csv', 'Se cargaron 50 de 50 filas · 0 errores'],
  ] as const) {
    const card = page.getByTestId(`csv-card-${kind}`)
    await setFiles(card.locator('input[type=file]'), join(DEMO, file))
    await card.getByRole('button', { name: /^Cargar \d+ filas válidas$/ }).click()
    await expect(card.getByTestId(`result-${kind}`)).toHaveText(msg)
  }

  // 4. Los 25 documentos
  const docs = page.getByTestId('documents-card')
  await setFiles(docs.locator('input[type=file]'), DOCS)
  await docs.getByRole('button', { name: `Subir ${DOCS.length} documentos` }).click()
  await expect(docs.getByTestId('result-documentos')).toContainText('Se subieron 25 de 25', { timeout: 120_000 })

  // 5. Procesar (hasta 10 min)
  await page.goto('/dashboard/documentos')
  const t0 = Date.now()
  await page.getByRole('button', { name: /^Procesar documentos pendientes \(25\)$/ }).click()
  await expect(page.getByTestId('documents-totals')).toContainText('25 listos · 0 con error', { timeout: 10 * 60_000 })
  report.procesamiento_ms = Date.now() - t0
  report.totales_documentos = await page.getByTestId('documents-totals').textContent()

  // 6. Hito 1: "✔ Cumple"
  await page.goto('/dashboard/carga')
  await expect(summary).toContainText('✔ Cumple')
  report.hito1 = (await summary.textContent())?.replace(/\s+/g, ' ').trim()

  // 7. Hito 3 (semáforo): B primero y en riesgo; A y C en plan
  await page.goto('/dashboard')
  const rows = page.locator('[data-testid^="risk-row-"]')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toHaveAttribute('data-testid', 'risk-row-B')
  await expect(page.getByTestId('risk-row-B')).toContainText('En riesgo')
  for (const code of ['A', 'C']) await expect(page.getByTestId(`risk-row-${code}`)).toContainText('En plan')

  // 8. Hito 2 (regla): solo el cálculo de evaluateRisk
  const riskMs = msOf(await page.getByTestId('risk-ms').textContent())
  expect(riskMs).toBeLessThan(200)
  report.regla_ms = riskMs

  // 9 y 10. "¿Por qué se atrasó la obra B?": fuente ObraB_ y búsqueda < 200 ms
  await page.goto('/dashboard/asistente')
  const b = await ask(page, '¿Por qué se atrasó la obra B?')
  expect(b.respaldo).toBe(false)
  expect(b.fuentes.some((f) => /^\d+\.\s*ObraB_/.test(f))).toBe(true)
  expect(b.searchMs).toBeLessThan(200)

  // 11. Pregunta fuera de los documentos
  const merida = await ask(page, '¿Qué temperatura hay en Mérida?')
  expect(merida.respuesta).toContain('No encontré información')

  // 12. 5 preguntas del respaldo (la primera es la del paso 9): cada búsqueda y el promedio < 200 ms
  const five = [b]
  for (const q of [
    '¿Cuál es el plan de recuperación de la obra B?',
    '¿Cuánto es la penalización por atraso de la obra B?',
    '¿Cómo va la obra C?',
    '¿Pasaron las pruebas de concreto de la obra C?',
  ]) {
    five.push(await ask(page, q))
  }
  for (const r of five) expect(r.searchMs).toBeLessThan(200)
  const avg = five.reduce((s, r) => s + r.searchMs, 0) / five.length
  expect(avg).toBeLessThan(200)

  report.preguntas = [...five, merida]
  report.busqueda_ms = five.map((r) => r.searchMs)
  report.busqueda_promedio_ms = Math.round(avg * 100) / 100
  report.fin = new Date().toISOString()
  mkdirSync('test-results', { recursive: true })
  writeFileSync(process.env.DEMO_OUT ?? join('test-results', 'demo-report.json'), JSON.stringify(report, null, 2))
})
