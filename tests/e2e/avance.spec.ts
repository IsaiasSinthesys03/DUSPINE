import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { join } from 'node:path'
import { syntheticJpeg } from './helpers/images'
import { setFiles } from './helpers/files'

// M10 – Avance semanal con fotos (docs/modulos/M10_AVANCE_SEMANAL.md §6).
// Captura sobre la obra B, semana 12 (planeado 85 %, real 64 % → desviación 21, en riesgo).
// Al terminar deja B como estaba: semana 12 con 64 % de origen CSV, sin capturas ni fotos.
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

process.loadEnvFile('.env.local')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORG = '00000000-0000-0000-0000-000000000001'
let B = ''

async function listAll(prefix: string): Promise<string[]> {
  const out: string[] = []
  const { data } = await admin.storage.from('evidencias').list(prefix, { limit: 1000 })
  for (const it of data ?? []) {
    if (it.id === null) out.push(...(await listAll(`${prefix}/${it.name}`)))
    else out.push(`${prefix}/${it.name}`)
  }
  return out
}

async function restoreB() {
  const { data } = await admin.from('projects').select('id').eq('organization_id', ORG).eq('code', 'B').single()
  B = data!.id
  const paths = await listAll(`${ORG}/${B}/avance`)
  if (paths.length) await admin.storage.from('evidencias').remove(paths)
  await admin.from('progress_captures').delete().eq('project_id', B) // borra sus fotos en cascada
  // El backend de confianza puede regresar la semana a su valor del CSV (migración 000700)
  const { error } = await admin
    .from('project_schedule')
    .update({ actual_progress: 64, actual_source: 'csv', captured_by: null, captured_at: null })
    .eq('project_id', B)
    .eq('week', 12)
  if (error) throw error
}
test.beforeAll(restoreB)
test.afterAll(restoreB)

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}
// Cada contexto abierto se cierra al terminar la prueba: las páginas que quedan abiertas siguen
// suscritas a Realtime y refrescándose, y cargan de más al servidor de desarrollo.
const opened: BrowserContext[] = []
test.afterEach(async () => {
  for (const c of opened.splice(0)) await c.close()
})

async function as(browser: Browser, email: string, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 812 }, hasTouch: true } : {})
  opened.push(ctx)
  const page = await ctx.newPage()
  await login(page, email)
  return page
}

async function capture(page: Page, actual: string, photos: number) {
  await page.goto('/dashboard/avance')
  const obra = page.getByLabel('Obra*')
  await obra.selectOption({ label: (await obra.locator('option', { hasText: /^B · / }).textContent())! })
  await page.getByLabel('Semana*').selectOption('12')
  await expect(page.getByTestId('week-info')).toContainText('Planeado: 85%')
  await page.getByLabel('Avance real (%)*').fill(actual)
  for (let i = 0; i < photos; i++) {
    const img = await syntheticJpeg(page, 1200, 900)
    await setFiles(page.getByTestId('picker-avance-gallery'), { name: `avance-${i}.jpg`, mimeType: 'image/jpeg', buffer: img })
  }
}

/** Desviación mostrada en el tablero para B y su estado. */
async function boardB(page: Page) {
  await page.goto('/dashboard')
  // Se acota a la tabla del tablero (durante una navegación puede haber dos copias de la página)
  const board = page.getByTestId('risk-board').last()
  await expect(board.getByTestId('risk-row-B')).toBeVisible()
  return {
    deviation: (await board.getByTestId('deviation-B').textContent())!.trim(),
    status: await board.getByTestId('risk-row-B').getAttribute('data-status'),
  }
}

test('residente en 375 px: B pasa a verde con una captura; la vista previa coincide con el tablero', async ({ browser }) => {
  const res = await as(browser, 'residente@duspine.test', true)
  expect(await boardB(res)).toEqual({ deviation: '−21.0 pts', status: 'riesgo' })

  await capture(res, '76', 0)
  const preview = res.getByTestId('risk-preview')
  await expect(preview).toHaveAttribute('data-status', 'en_plan')
  await expect(preview).toContainText('−9.0 pts')
  await expect(preview).toContainText('El avance sube 19% en una semana') // advertencia, no bloquea
  await expect(res.getByTestId('picker-avance').getByTestId('privacy-notice')).toHaveText('No fotografíes rostros ni personas.')

  // Sin fotos no se guarda
  await res.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(res.getByTestId('capture-form')).toContainText('Agrega al menos 1 foto de avance')

  const img = await syntheticJpeg(res, 1600, 1200)
  await setFiles(res.getByTestId('picker-avance-gallery'), { name: 'estribo.jpg', mimeType: 'image/jpeg', buffer: img })
  expect(await res.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await res.screenshot({ path: 'test-results/avance-captura-375.png', fullPage: true })
  await res.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(res.getByTestId('capture-result')).toContainText('Avance de B semana 12 guardado: 76% · 1 foto', { timeout: 60_000 })

  // El tablero muestra lo mismo que la vista previa
  expect(await boardB(res)).toEqual({ deviation: '−9.0 pts', status: 'en_plan' })
  const { data: row } = await admin.from('project_schedule').select('actual_progress, actual_source').eq('project_id', B).eq('week', 12).single()
  expect([Number(row!.actual_progress), row!.actual_source]).toEqual([76, 'panel'])
})

test('recargar programa_obra.csv conserva la semana capturada y lo avisa', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/carga')
  const card = ger.getByTestId('csv-card-programa')
  await setFiles(card.locator('input[type=file]'), join('data', 'demo', 'programa_obra.csv'))
  await card.getByRole('button', { name: /^Cargar \d+ filas válidas$/ }).click()
  await expect(card.getByTestId('result-programa')).toHaveText(
    'Se cargaron 36 de 36 filas · 0 errores · Se conservó 1 semana capturada en el panel'
  )
  await expect(ger.getByTestId('hito-summary')).toContainText('Semanas de programa: 36/36')
  const { data: row } = await admin.from('project_schedule').select('actual_progress, actual_source').eq('project_id', B).eq('week', 12).single()
  expect([Number(row!.actual_progress), row!.actual_source]).toEqual([76, 'panel'])
  expect((await boardB(ger)).status).toBe('en_plan')
})

test('otra captura regresa B a rojo (vista previa y tablero)', async ({ browser }) => {
  const res = await as(browser, 'residente@duspine.test', true)
  await capture(res, '64', 2)
  await expect(res.getByTestId('risk-preview')).toHaveAttribute('data-status', 'riesgo')
  await expect(res.getByTestId('risk-preview')).toContainText('−21.0 pts')
  await res.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(res.getByTestId('capture-result')).toContainText('Avance de B semana 12 guardado: 64% · 2 fotos', { timeout: 60_000 })
  await expect(res.getByTestId('recent-captures')).toContainText('64%')
  expect(await boardB(res)).toEqual({ deviation: '−21.0 pts', status: 'riesgo' })
})

test('galería por semana en la pestaña Avance del detalle de B', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto(`/dashboard/obras/${B}?pestana=avance`)
  const w12 = ger.getByTestId('week-12')
  await expect(w12).toContainText('Semana 12')
  await expect(w12).toContainText('2 capturas')
  await expect(w12.getByTestId('capture')).toHaveCount(2)
  await expect(w12.getByTestId('capture').first()).toContainText('64% (antes 76%)') // la más reciente primero
  await expect(w12.getByTestId('progress-thumb')).toHaveCount(3)
  await expect(ger.getByTestId('week-11')).toContainText('(CSV, sin fotos)')
  await ger.screenshot({ path: 'test-results/avance-galeria.png', fullPage: true })
})

test('el cabo no puede capturar avance: sin menú y "No tienes permiso" por URL', async ({ browser }) => {
  const cabo = await as(browser, 'cabo@duspine.test')
  await expect(cabo.locator('[data-sidebar="content"] [data-sidebar="menu-button"]').filter({ hasText: 'Avance' })).toHaveCount(0)
  await cabo.goto('/dashboard/avance')
  await expect(cabo.getByText('No tienes permiso para ver esta sección')).toBeVisible()
  // Pero sí ve la galería en el detalle de la obra
  await cabo.goto(`/dashboard/obras/${B}?pestana=avance`)
  await expect(cabo.getByTestId('week-12').getByTestId('progress-thumb')).toHaveCount(3)
})

test('al terminar, B queda como estaba (64 %, origen CSV, en riesgo)', async ({ browser }) => {
  await restoreB()
  const { data: row } = await admin.from('project_schedule').select('actual_progress, actual_source, captured_by').eq('project_id', B).eq('week', 12).single()
  expect([Number(row!.actual_progress), row!.actual_source, row!.captured_by]).toEqual([64, 'csv', null])
  expect(await listAll(`${ORG}/${B}/avance`)).toEqual([])
  const ger = await as(browser, 'gerente@duspine.test')
  expect(await boardB(ger)).toEqual({ deviation: '−21.0 pts', status: 'riesgo' })
})
