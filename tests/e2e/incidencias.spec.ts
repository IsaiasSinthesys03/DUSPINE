import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { setFiles } from './helpers/files'

// M8 – Incidencias operativas (docs/modulos/M8_INCIDENCIAS.md §6).
// Registra una incidencia de prueba en B (título único) y la borra al final con el cliente admin;
// usa la obra temporal Z7 (el cabo NO es miembro) para probar la visibilidad. No toca las del CSV.
test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

process.loadEnvFile('.env.local')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORG = '00000000-0000-0000-0000-000000000001'
const TITLE = `Fuga en cimbra E2E ${Date.now().toString(36)}`
const Z7_TITLE = 'Incidencia oculta para el cabo'
let incidentUrl = ''
let incidentId = ''
let z7Id = ''
let z7IncidentId = ''

async function cleanup() {
  await admin.from('incidents').delete().eq('organization_id', ORG).like('title', 'Fuga en cimbra E2E %')
  await admin.from('projects').delete().eq('organization_id', ORG).eq('code', 'Z7')
}

test.beforeAll(async () => {
  await cleanup()
  const { data: z7, error } = await admin
    .from('projects')
    .insert({ organization_id: ORG, code: 'Z7', name: 'Obra temporal sin el cabo', is_active: true })
    .select('id')
    .single()
  if (error) throw error
  z7Id = z7.id
  const { data: inc, error: e2 } = await admin
    .from('incidents')
    .insert({
      organization_id: ORG, project_id: z7Id, folio: 1, occurred_on: '2026-11-20', category: 'CALIDAD',
      // source 'panel' para no alterar el conteo del Hito 1 (que cuenta solo source = 'csv')
      priority: 'NORMAL', status: 'OPEN', title: Z7_TITLE, description: 'Temporal', source: 'panel',
    })
    .select('id')
    .single()
  if (e2) throw e2
  z7IncidentId = inc.id
})
test.afterAll(cleanup)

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
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 812 } } : {})
  opened.push(ctx)
  const page = await ctx.newPage()
  await login(page, email)
  return page
}

/** "Incidencias abiertas" de B en el tablero (columna 7 de la fila de B). */
async function openOfB(page: Page) {
  await page.goto('/dashboard')
  const text = (await page.getByTestId('risk-row-B').locator('td').nth(6).textContent())!
  return Number(text.match(/^\d+/)![0])
}

const historyHas = (page: Page, text: string | RegExp) => expect(page.getByTestId('history')).toContainText(text)

test('el cabo registra desde 375 px en B; no ve Z7; el contador de B en el tablero sube en 1', async ({ browser }) => {
  const gerente = await as(browser, 'gerente@duspine.test')
  const before = await openOfB(gerente)

  const cabo = await as(browser, 'cabo@duspine.test', true)
  await cabo.goto('/dashboard/incidencias')
  await cabo.getByRole('link', { name: 'Registrar incidencia' }).click() // botón flotante en celular
  await expect(cabo).toHaveURL(/\/dashboard\/incidencias\/nueva$/)

  const obra = cabo.getByLabel('Obra*')
  await expect(obra.locator('option', { hasText: /^B · / })).toHaveCount(1)
  await expect(obra.locator('option', { hasText: /^Z7 · / })).toHaveCount(0) // no es miembro
  await expect(cabo.getByLabel('Costo estimado (MXN)')).toHaveCount(0) // el cabo no captura costos
  await expect(cabo.getByText('No fotografíes rostros ni personas.')).toBeVisible()

  await obra.selectOption({ label: (await obra.locator('option', { hasText: /^B · / }).textContent())! })
  await cabo.getByLabel('Categoría*').selectOption('SEGURIDAD')
  await cabo.getByLabel('Crítica').check()
  await cabo.getByLabel('Título*').fill(TITLE)
  await cabo.getByLabel('Descripción*').fill('Escurre concreto por la junta de la cimbra del eje 4.')
  await cabo.getByLabel('Ubicación en obra').fill('Eje 4, nivel 2')
  expect(await cabo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await cabo.screenshot({ path: 'test-results/incidencia-nueva-375.png', fullPage: true })
  await cabo.getByRole('button', { name: 'Registrar incidencia' }).click()

  await expect(cabo).toHaveURL(/\/dashboard\/incidencias\/[0-9a-f-]{36}$/)
  incidentUrl = new URL(cabo.url()).pathname
  incidentId = incidentUrl.split('/').pop()!
  await expect(cabo.getByTestId('incident-title')).toContainText(/^B-\d+ · /)
  await expect(cabo.getByTestId('incident-status')).toHaveText('Abierta')
  await expect(cabo.getByTestId('incident-costs')).toHaveCount(0)
  await historyHas(cabo, 'Luis Canul registró la incidencia')
  await cabo.screenshot({ path: 'test-results/incidencia-detalle-cabo-375.png', fullPage: true })

  // Z7: el cabo no la ve ni por URL
  await cabo.goto(`/dashboard/incidencias/${z7IncidentId}`)
  await expect(cabo.getByTestId('incident-not-found')).toContainText('No encontramos esa incidencia o no tienes acceso a ella')

  expect(await openOfB(gerente)).toBe(before + 1)
  // Bloque de críticas del tablero
  await expect(gerente.getByTestId('critical-incidents')).toContainText(TITLE)
})

test('residente: ve costos, asigna al cabo y comenta; el historial lo registra', async ({ browser }) => {
  const res = await as(browser, 'residente@duspine.test')
  await res.goto(incidentUrl)
  await expect(res.getByTestId('incident-costs')).toContainText('Costo estimado $0.00')
  await res.getByLabel('Asignado:').selectOption({ label: 'Luis Canul (Cabo)' })
  await expect(res.getByText('Asignada a Luis Canul')).toBeVisible()
  await res.getByPlaceholder('Escribe un comentario').fill('Ya pedí el material para sellar la junta.')
  await res.getByRole('button', { name: 'Comentar' }).click()
  await expect(res.getByTestId('comments')).toContainText('Ya pedí el material para sellar la junta.')
  await historyHas(res, 'Carlos Pérez asignó a Luis Canul')
  await historyHas(res, 'Carlos Pérez comentó')
  await res.screenshot({ path: 'test-results/incidencia-detalle-residente.png', fullPage: true })

  const cabo = await as(browser, 'cabo@duspine.test')
  await cabo.goto(incidentUrl)
  await expect(cabo.getByTestId('assigned-to')).toHaveText('Asignado: Luis Canul')
  await expect(cabo.getByTestId('incident-costs')).toHaveCount(0)
  await expect(cabo.getByTestId('comments')).toContainText('Ya pedí el material')
})

test('flujo de estados: revisión pide foto, devolver/cerrar/reabrir/rechazar con motivo; el tablero baja al cerrar', async ({ browser }) => {
  const gerente = await as(browser, 'gerente@duspine.test')
  const cabo = await as(browser, 'cabo@duspine.test')
  const res = await as(browser, 'residente@duspine.test')

  // Sin foto de solución: "Enviar a revisión" deshabilitado con el motivo
  await cabo.goto(incidentUrl)
  const send = cabo.getByRole('button', { name: 'Enviar a revisión' })
  await expect(send).toBeDisabled()
  await expect(cabo.getByTestId('status-actions')).toContainText('Requiere al menos una foto de la solución')

  // Mientras llega la Fase 13, la foto de solución se registra con el cliente admin
  const { data: cab } = await admin.from('users').select('id').eq('email', 'cabo@duspine.test').single()
  const { data: inc } = await admin.from('incidents').select('project_id').eq('id', incidentId).single()
  const { error } = await admin.from('incident_photos').insert({
    organization_id: ORG, incident_id: incidentId, kind: 'solucion', mime_type: 'image/jpeg', size_bytes: 1000,
    storage_path: `${ORG}/${inc!.project_id}/incidencias/${incidentId}/${randomUUID()}.jpg`, uploaded_by: cab!.id,
  })
  expect(error).toBeNull()

  await cabo.reload()
  await cabo.getByRole('button', { name: 'Enviar a revisión' }).click()
  await expect(cabo.getByTestId('incident-status')).toHaveText('En revisión')
  // El asignado no tiene más acciones en revisión
  await expect(cabo.getByTestId('status-actions')).toHaveCount(0)

  // Devolver sin motivo → error; con motivo → Abierta
  await res.goto(incidentUrl)
  await res.getByRole('button', { name: 'Devolver a abierta' }).click()
  await res.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.getByRole('dialog').getByRole('alert')).toContainText('motivo')
  await res.getByLabel('Motivo*').fill('Falta sellar la junta inferior')
  await res.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.getByTestId('incident-status')).toHaveText('Abierta')
  await expect(res.getByTestId('status-reason')).toHaveText('Último motivo: Falta sellar la junta inferior')

  // Otra vez a revisión (el residente gestiona) y cerrar con costo real
  await res.getByRole('button', { name: 'Enviar a revisión' }).click()
  await expect(res.getByTestId('incident-status')).toHaveText('En revisión')
  const before = await openOfB(gerente)
  await res.goto(incidentUrl)
  await res.getByRole('button', { name: 'Cerrar' }).click()
  await res.getByLabel('Costo real (MXN)').fill('7900')
  await res.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.getByTestId('incident-status')).toHaveText('Cerrada')
  await expect(res.getByTestId('incident-costs')).toContainText('Costo real $7,900.00')
  expect(await openOfB(gerente)).toBe(before - 1)

  // Reabrir (motivo) y rechazar (motivo): queda Rechazada y no cuenta como abierta
  await res.getByRole('button', { name: 'Reabrir' }).click()
  await res.getByLabel('Motivo*').fill('Volvió a escurrir')
  await res.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.getByTestId('incident-status')).toHaveText('Abierta')
  await res.getByRole('button', { name: 'Rechazar' }).click()
  await res.getByLabel('Motivo*').fill('Prueba E2E')
  await res.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.getByTestId('incident-status')).toHaveText('Rechazada')

  for (const t of [
    'Luis Canul cambió el estado de Abierta a En revisión',
    'cambió el estado de En revisión a Abierta. Motivo: Falta sellar la junta inferior',
    'cambió el estado de En revisión a Cerrada',
    'cambió los costos: real — → $7,900.00',
    'cambió el estado de Cerrada a Abierta. Motivo: Volvió a escurrir',
    'cambió el estado de Abierta a Rechazada. Motivo: Prueba E2E',
  ]) {
    await historyHas(res, t)
  }
  await res.screenshot({ path: 'test-results/incidencia-historial.png', fullPage: true })
})

test('carga: el CSV que coincide con la incidencia del panel se reporta como error; el Hito 1 sigue en 50/50', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  const { data: inc } = await admin.from('incidents').select('occurred_on, folio').eq('id', incidentId).single()
  await page.goto('/dashboard/carga')
  await expect(page.getByTestId('hito-summary')).toContainText('Incidencias: 50/50')

  const csv = `obra,fecha,tipo,prioridad,estado,titulo,descripcion,costo_estimado\nB,${inc!.occurred_on},SEGURIDAD,NORMAL,OPEN,${TITLE},Choque con el panel,0\n`
  const card = page.getByTestId('csv-card-incidencias')
  await setFiles(card.locator('input[type=file]'), { name: 'choque.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(card.getByTestId('preview-incidencias')).toHaveText('1 filas detectadas · 0 válidas · 1 con error')
  await expect(card).toContainText(`Ya existe una incidencia registrada en el panel con ese título en esa fecha (B-${inc!.folio})`)
})

test('lista: filtros en la URL y "Solo mías" por omisión para el cabo', async ({ browser }) => {
  const cabo = await as(browser, 'cabo@duspine.test')
  await cabo.goto('/dashboard/incidencias?estado=todas')
  await expect(cabo.getByLabel('Mostrar')).toHaveValue('1')
  await expect(cabo.getByTestId('incidents-table')).toContainText(TITLE)
  await expect(cabo.getByTestId('incident-totals')).toHaveCount(0)

  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/incidencias?obra=B&estado=REJECTED')
  await expect(ger.getByLabel('Mostrar')).toHaveValue('0')
  await expect(ger.getByTestId('incident-totals')).toContainText('Costo estimado abierto')
  const rows = ger.getByTestId('incidents-table').locator('tbody tr')
  await expect(rows.filter({ hasText: TITLE })).toHaveCount(1)
  for (const r of await rows.all()) await expect(r).toContainText('Rechazada')
})
