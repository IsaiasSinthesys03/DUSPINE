import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

// M12 – Tiempo real y notificaciones (docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md §5).
// Dos navegadores (residente y cabo). Datos temporales: incidencias "Tiempo real E2E …" en B y la
// obra Z5 (el cabo no es miembro). Al terminar se borran (incluidas sus notificaciones en cascada).
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

process.loadEnvFile('.env.local')
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
const ORG = '00000000-0000-0000-0000-000000000001'
const MARK = `Tiempo real E2E ${Date.now().toString(36)}`
const LIVE_MS = 3000 // meta: el cambio aparece en 3 s o menos
let incidentUrl = ''
let B = ''

async function cleanup() {
  await admin.from('incidents').delete().eq('organization_id', ORG).like('title', 'Tiempo real E2E %')
  await admin.from('projects').delete().eq('organization_id', ORG).eq('code', 'Z5')
}
test.beforeAll(async () => {
  await cleanup()
  B = (await admin.from('projects').select('id').eq('organization_id', ORG).eq('code', 'B').single()).data!.id
})
test.afterAll(cleanup)

async function open(browser: Browser, email: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await page.waitForURL(/\/dashboard$/)
  return { ctx, page }
}
const liveOn = (page: Page) => expect(page.getByTestId('realtime-page')).toHaveAttribute('data-live', '1', { timeout: 15_000 })

/** Espera la banda "Hay cambios nuevos" (≤ 3 s), pulsa "Actualizar" y devuelve cuánto tardó la banda. */
async function applyLive(page: Page): Promise<number> {
  const t0 = Date.now()
  const banner = page.getByTestId('realtime-banner')
  await expect(banner).toBeVisible({ timeout: LIVE_MS })
  const ms = Date.now() - t0
  await expect(banner).toContainText('Hay cambios nuevos')
  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Actualizar' }).click()])
  await expect(banner).toHaveCount(0)
  return ms
}

test('una incidencia nueva y un cambio de estado avisan en el otro navegador en ≤ 3 s y se ven al actualizar', async ({ browser }) => {
  const res = await open(browser, 'residente@duspine.test')
  const cabo = await open(browser, 'cabo@duspine.test')
  await res.page.goto('/dashboard/incidencias?estado=todas&obra=B')
  await liveOn(res.page)

  // El cabo registra; al residente le aparece la banda y al actualizar ve la incidencia
  await cabo.page.goto('/dashboard/incidencias/nueva')
  const obra = cabo.page.getByLabel('Obra*')
  await obra.selectOption({ label: (await obra.locator('option', { hasText: /^B · / }).textContent())! })
  await cabo.page.getByLabel('Categoría*').selectOption('SEGURIDAD')
  await cabo.page.getByLabel('Título*').fill(`${MARK} nueva`)
  await cabo.page.getByLabel('Descripción*').fill('Creada para la prueba de tiempo real.')
  await cabo.page.getByRole('button', { name: 'Registrar incidencia' }).click()
  await cabo.page.waitForURL(/\/dashboard\/incidencias\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  const newMs = await applyLive(res.page)
  await expect(res.page.getByText(`${MARK} nueva`).first()).toBeVisible()
  incidentUrl = new URL(cabo.page.url()).pathname

  // El residente cambia el estado (rechaza); el cabo, con el detalle abierto, recibe la banda
  await liveOn(cabo.page)
  await res.page.goto(incidentUrl)
  await res.page.getByRole('button', { name: 'Rechazar' }).click()
  await res.page.getByLabel('Motivo*').fill('Duplicada (prueba de tiempo real)')
  await res.page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.page.getByTestId('incident-status')).toHaveText('Rechazada')
  const statusMs = await applyLive(cabo.page)
  await expect(cabo.page.getByTestId('incident-status')).toHaveText('Rechazada')
  console.log(`Banda en vivo: incidencia nueva ${newMs} ms · cambio de estado ${statusMs} ms`)
  await cabo.ctx.close()
  await res.ctx.close()
})

test('notificaciones: asignación, estado y comentario llegan a quien corresponde y nunca a quien hizo el cambio', async ({ browser }) => {
  const res = await open(browser, 'residente@duspine.test')
  const cabo = await open(browser, 'cabo@duspine.test')
  const ids = Object.fromEntries(
    ((await admin.from('users').select('id, email').in('email', ['residente@duspine.test', 'cabo@duspine.test'])).data ?? []).map((u) => [u.email, u.id])
  )
  await admin.from('notifications').delete().in('user_id', Object.values(ids))
  await expect(cabo.page.getByTestId('live-indicator')).toHaveAttribute('data-live', '1', { timeout: 15_000 })

  // Reabrir (estado) y asignar al cabo: el cabo recibe ambas; el residente (autor) ninguna
  await res.page.goto(incidentUrl)
  await res.page.getByRole('button', { name: 'Reabrir' }).click()
  await res.page.getByLabel('Motivo*').fill('Se confirma la fuga')
  await res.page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(res.page.getByTestId('incident-status')).toHaveText('Abierta')
  await res.page.getByLabel('Asignado:').selectOption({ label: 'Luis Canul (Cabo)' })
  await expect(res.page.getByText('Asignada a Luis Canul')).toBeVisible()
  const t0 = Date.now()
  await expect(cabo.page.getByTestId('notification-count')).toHaveText('2', { timeout: LIVE_MS })
  console.log(`Campana del cabo: 2 notificaciones en ${Date.now() - t0} ms`)

  // El residente comenta → al cabo (creador y asignado); el cabo comenta → al residente (comentó antes)
  await res.page.getByPlaceholder('Escribe un comentario').fill('Voy en camino')
  await res.page.getByRole('button', { name: 'Comentar' }).click()
  await expect(cabo.page.getByTestId('notification-count')).toHaveText('3', { timeout: LIVE_MS })
  await cabo.page.goto(incidentUrl)
  await cabo.page.getByPlaceholder('Escribe un comentario').fill('Aquí lo espero')
  await cabo.page.getByRole('button', { name: 'Comentar' }).click()
  await expect(res.page.getByTestId('notification-count')).toHaveText('1', { timeout: LIVE_MS })

  const { data: rows } = await admin.from('notifications').select('user_id, type').in('user_id', Object.values(ids)).order('created_at')
  const byUser = (email: string) => rows!.filter((r) => r.user_id === ids[email]).map((r) => r.type).sort()
  expect(byUser('cabo@duspine.test')).toEqual(['asignada', 'comentario', 'estado'])
  expect(byUser('residente@duspine.test')).toEqual(['comentario']) // solo el comentario del cabo, nada de lo que él hizo
  await cabo.ctx.close()
  await res.ctx.close()
})

test('campana: abrir una notificación la marca como leída; "Marcar todas como leídas"', async ({ browser }) => {
  const cabo = await open(browser, 'cabo@duspine.test')
  await expect(cabo.page.getByTestId('notification-count')).toHaveText('3')
  await cabo.page.getByTestId('notification-bell').click()
  const items = cabo.page.getByTestId('notification-item')
  await expect(items).toHaveCount(3)
  await expect(cabo.page.getByTestId('notification-list')).toContainText('Incidencia B-')
  await expect(cabo.page.getByTestId('notification-list')).toContainText(': Abierta') // estado en español
  await cabo.page.screenshot({ path: 'test-results/campana.png' })
  await items.filter({ hasText: 'asignada a ti' }).click()
  await cabo.page.waitForURL(new RegExp(`${incidentUrl}$`))
  await expect(cabo.page.getByTestId('notification-count')).toHaveText('2')
  await cabo.page.getByTestId('notification-bell').click()
  await cabo.page.getByRole('button', { name: 'Marcar todas como leídas' }).click()
  await expect(cabo.page.getByTestId('notification-count')).toHaveCount(0)
  await cabo.ctx.close()
})

test('Realtime respeta la RLS: el cabo no recibe eventos de obras ajenas ni ve costos en los eventos', async () => {
  const { data: z5 } = await admin.from('projects').insert({ organization_id: ORG, code: 'Z5', name: 'Obra temporal tiempo real', is_active: true }).select('id').single()
  const cabo = createClient(URL_, ANON, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: s } = await cabo.auth.signInWithPassword({ email: 'cabo@duspine.test', password: 'Duspine2026!' })
  cabo.realtime.setAuth(s.session!.access_token)
  const received: Record<string, unknown>[] = []
  const ch = cabo
    .channel('prueba-rls')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'incidents' }, (p) => received.push(p.new as Record<string, unknown>))
  await new Promise<void>((resolve, reject) => ch.subscribe((st) => (st === 'SUBSCRIBED' ? resolve() : st === 'CHANNEL_ERROR' ? reject(new Error(st)) : undefined)))

  const base = { organization_id: ORG, occurred_on: '2026-11-27', category: 'CALIDAD', priority: 'NORMAL', status: 'OPEN', description: 'Realtime', source: 'panel', estimated_cost: 777, actual_cost: 555 }
  await admin.from('incidents').insert({ ...base, project_id: z5!.id, folio: 1, title: `${MARK} ajena` })
  await admin.from('incidents').insert({ ...base, project_id: B, folio: 9001, title: `${MARK} propia` })
  await new Promise((r) => setTimeout(r, 5000))
  await cabo.removeChannel(ch)

  const titles = received.map((r) => r.title)
  expect(titles).toContain(`${MARK} propia`) // de una obra donde es miembro
  expect(titles).not.toContain(`${MARK} ajena`) // de Z5, donde no es miembro
  for (const r of received) {
    expect(r).not.toHaveProperty('estimated_cost')
    expect(r).not.toHaveProperty('actual_cost')
  }
})

test('tablero: la banda avisa en ≤ 3 s; al actualizar "Incidencias abiertas" de B sube en 1 y baja al rechazarla', async ({ browser }) => {
  const ger = await open(browser, 'gerente@duspine.test')
  await liveOn(ger.page)
  const openCell = ger.page.getByTestId('risk-board').getByTestId('risk-row-B').locator('td').nth(6)
  const openOfB = async () => Number((await openCell.textContent())!.match(/^\d+/)![0])
  const before = await openOfB()

  const { data: inc } = await admin
    .from('incidents')
    .insert({ organization_id: ORG, project_id: B, folio: 9003, occurred_on: '2026-11-27', category: 'SEGURIDAD', priority: 'NORMAL', status: 'OPEN', title: `${MARK} tablero`, description: 'Realtime tablero', source: 'panel' })
    .select('id')
    .single()
  const upMs = await applyLive(ger.page)
  await expect(openCell).toHaveText(new RegExp(`^${before + 1}\\b`))
  await liveOn(ger.page)

  await admin.from('incidents').update({ status: 'REJECTED', status_reason: 'Prueba de tiempo real' }).eq('id', inc!.id)
  const downMs = await applyLive(ger.page)
  await expect(openCell).toHaveText(new RegExp(`^${before}\\b`))
  console.log(`Banda del tablero: alta ${upMs} ms · rechazo ${downMs} ms`)
  expect(await openOfB()).toBe(before)
  await ger.ctx.close()
})

test('indicador "En vivo": se apaga al cortar la red y se reconecta solo', async ({ browser }) => {
  const cabo = await open(browser, 'cabo@duspine.test')
  await cabo.page.goto(`/dashboard/obras/${B}?pestana=incidencias`)
  const ind = cabo.page.getByTestId('live-indicator')
  await expect(ind).toHaveAttribute('data-live', '1', { timeout: 15_000 })
  await expect(ind).toHaveText('En vivo')

  await cabo.ctx.setOffline(true)
  await expect(ind).toHaveAttribute('data-live', '0', { timeout: 15_000 })
  await expect(ind).toHaveText('Sin actualización en vivo')
  await cabo.ctx.setOffline(false)
  await expect(ind).toHaveAttribute('data-live', '1', { timeout: 30_000 })

  // Tras reconectar, un cambio vuelve a avisar con la banda
  await liveOn(cabo.page)
  const { data: inc } = await admin
    .from('incidents')
    .insert({ organization_id: ORG, project_id: B, folio: 9002, occurred_on: '2026-11-27', category: 'CALIDAD', priority: 'NORMAL', status: 'OPEN', title: `${MARK} reconexión`, description: 'Realtime', source: 'panel' })
    .select('id')
    .single()
  expect(inc).toBeTruthy()
  await applyLive(cabo.page)
  await expect(cabo.page.getByText(`${MARK} reconexión`).first()).toBeVisible()
  await cabo.ctx.close()
})
