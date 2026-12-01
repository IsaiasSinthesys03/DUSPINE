import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { hasExif, jpegSize, syntheticJpeg, withGpsExif } from './helpers/images'
import { setFiles } from './helpers/files'

// M9 – Evidencia con fotos (docs/modulos/M9_EVIDENCIA_FOTOS.md §5).
// Incidencia de prueba en B (título único) y obra temporal Z6 sin el cabo; todo se borra al final
// (filas y archivos del bucket evidencias). No toca las incidencias del CSV.
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

process.loadEnvFile('.env.local')
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
const ORG = '00000000-0000-0000-0000-000000000001'
const TITLE = `Grieta en losa fotos E2E ${Date.now().toString(36)}`
const PRIVACY = 'No fotografíes rostros ni personas.'
let incidentId = ''
let incidentUrl = ''
let projectB = ''
let z6Path = ''

async function folderObjects(prefix: string): Promise<string[]> {
  const out: string[] = []
  const { data } = await admin.storage.from('evidencias').list(prefix, { limit: 1000 })
  for (const it of data ?? []) {
    if (it.id === null) out.push(...(await folderObjects(`${prefix}/${it.name}`)))
    else out.push(`${prefix}/${it.name}`)
  }
  return out
}

async function cleanup() {
  const { data: incs } = await admin.from('incidents').select('id, project_id').eq('organization_id', ORG).like('title', 'Grieta en losa fotos E2E %')
  for (const i of incs ?? []) {
    const paths = await folderObjects(`${ORG}/${i.project_id}/incidencias/${i.id}`)
    if (paths.length) await admin.storage.from('evidencias').remove(paths)
  }
  await admin.from('incidents').delete().eq('organization_id', ORG).like('title', 'Grieta en losa fotos E2E %')
  const { data: z6 } = await admin.from('projects').select('id').eq('organization_id', ORG).eq('code', 'Z6').maybeSingle()
  if (z6) {
    const paths = await folderObjects(`${ORG}/${z6.id}`)
    if (paths.length) await admin.storage.from('evidencias').remove(paths)
    await admin.from('projects').delete().eq('id', z6.id)
  }
}
test.beforeAll(cleanup)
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
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 812 }, hasTouch: true } : {})
  opened.push(ctx)
  const page = await ctx.newPage()
  await login(page, email)
  return page
}

test('cabo en 375 px: registra con foto de galería (GPS en EXIF) y agrega otra con la cámara; lo guardado mide ≤ 1600 px y no trae EXIF', async ({ browser }) => {
  const cabo = await as(browser, 'cabo@duspine.test', true)
  const original = withGpsExif(await syntheticJpeg(cabo, 4000, 3000))
  expect(hasExif(original)).toBe(true)
  expect(jpegSize(original)).toEqual({ width: 4000, height: 3000 })

  await cabo.goto('/dashboard/incidencias/nueva')
  const obra = cabo.getByLabel('Obra*')
  await obra.selectOption({ label: (await obra.locator('option', { hasText: /^B · / }).textContent())! })
  await cabo.getByLabel('Categoría*').selectOption('CALIDAD')
  await cabo.getByLabel('Título*').fill(TITLE)
  await cabo.getByLabel('Descripción*').fill('Grieta diagonal en la losa del nivel 1.')
  await expect(cabo.getByTestId('picker-problema').getByTestId('privacy-notice')).toHaveText(PRIVACY)
  // La cámara del celular se pide con capture="environment"; la galería, sin capture
  await expect(cabo.getByTestId('picker-problema-camera')).toHaveAttribute('capture', 'environment')
  await expect(cabo.getByTestId('picker-problema-gallery')).not.toHaveAttribute('capture')
  await setFiles(cabo.getByTestId('picker-problema-gallery'), { name: 'grieta.jpg', mimeType: 'image/jpeg', buffer: original })
  await expect(cabo.getByTestId('picker-item')).toHaveCount(1)
  expect(await cabo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await cabo.screenshot({ path: 'test-results/fotos-registro-375.png', fullPage: true })
  await cabo.getByRole('button', { name: 'Registrar incidencia' }).click()

  // Redirige al detalle después de comprimir y subir la foto: puede tardar con red lenta
  await expect(cabo).toHaveURL(/\/dashboard\/incidencias\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  incidentUrl = new URL(cabo.url()).pathname
  incidentId = incidentUrl.split('/').pop()!
  await expect(cabo.getByTestId('photos-problema').getByTestId('photo-thumb')).toHaveCount(1)

  // Cámara (mismo flujo, otro input)
  await setFiles(cabo.getByTestId('picker-problema-camera'), { name: 'camara.jpg', mimeType: 'image/jpeg', buffer: original })
  await expect(cabo.getByTestId('photos-problema').getByTestId('photo-thumb')).toHaveCount(2, { timeout: 30_000 })
  await cabo.screenshot({ path: 'test-results/fotos-detalle-375.png', fullPage: true })

  // Lo guardado en Storage: JPG ≤ 5 MB, lado mayor 1600 px, sin EXIF
  const { data: rows } = await admin.from('incident_photos').select('storage_path, size_bytes, width, height, kind').eq('incident_id', incidentId)
  expect(rows).toHaveLength(2)
  for (const r of rows!) {
    const { data: blob, error: dlError } = await admin.storage.from('evidencias').download(r.storage_path)
    if (!blob) throw new Error(`No se pudo descargar ${r.storage_path}: ${dlError?.message} ${JSON.stringify(dlError)}`)
    const saved = Buffer.from(await blob.arrayBuffer())
    expect(hasExif(saved)).toBe(false)
    expect(jpegSize(saved)).toEqual({ width: 1600, height: 1200 })
    expect(saved.length).toBe(r.size_bytes)
    expect(saved.length).toBeLessThanOrEqual(5 * 1024 * 1024)
  }
  const { data: inc } = await admin.from('incidents').select('project_id').eq('id', incidentId).single()
  projectB = inc!.project_id
})

test('"Enviar a revisión" se habilita al subir la foto de solución', async ({ browser }) => {
  const res = await as(browser, 'residente@duspine.test')
  await res.goto(incidentUrl)
  await res.getByLabel('Asignado:').selectOption({ label: 'Luis Canul (Cabo)' })
  await expect(res.getByText('Asignada a Luis Canul')).toBeVisible()

  const cabo = await as(browser, 'cabo@duspine.test', true)
  await cabo.goto(incidentUrl)
  const send = cabo.getByRole('button', { name: 'Enviar a revisión' })
  await expect(send).toBeDisabled()
  await expect(cabo.getByTestId('picker-solucion').getByTestId('privacy-notice')).toHaveText(PRIVACY)
  const img = await syntheticJpeg(cabo, 1200, 900)
  await setFiles(cabo.getByTestId('picker-solucion-gallery'), { name: 'solucion.jpg', mimeType: 'image/jpeg', buffer: img })
  await expect(cabo.getByTestId('photos-solucion').getByTestId('photo-thumb')).toHaveCount(1, { timeout: 30_000 })
  await expect(send).toBeEnabled()
  await send.click()
  await expect(cabo.getByTestId('incident-status')).toHaveText('En revisión')
})

test('formato no permitido y archivo que no es imagen se rechazan con el motivo', async ({ browser }) => {
  const res = await as(browser, 'residente@duspine.test')
  await res.goto(incidentUrl)
  await setFiles(res.getByTestId('picker-problema-gallery'), { name: 'anim.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
  await expect(res.getByTestId('picker-problema')).toContainText('Formato no permitido. Usa JPG, PNG o WEBP')
})

test('sin archivos huérfanos: si el registro falla (límite de 5), el archivo subido se borra', async ({ browser }) => {
  const prefix = `${ORG}/${projectB}/incidencias/${incidentId}`
  const res = await as(browser, 'residente@duspine.test')
  await res.goto(incidentUrl) // la página muestra 2 fotos de problema: el selector permite subir
  const before = await folderObjects(prefix)

  // Mientras tanto se completan 5 fotos de problema (filas sin archivo, solo para llegar al límite)
  const { data: uploader } = await admin.from('users').select('id').eq('email', 'residente@duspine.test').single()
  for (let k = 0; k < 3; k++) {
    const { error } = await admin.from('incident_photos').insert({
      organization_id: ORG, incident_id: incidentId, kind: 'problema', mime_type: 'image/jpeg', size_bytes: 10,
      storage_path: `${prefix}/${crypto.randomUUID()}.jpg`, uploaded_by: uploader!.id,
    })
    expect(error).toBeNull()
  }

  const img = await syntheticJpeg(res, 800, 600)
  await setFiles(res.getByTestId('picker-problema-gallery'), { name: 'sexta.jpg', mimeType: 'image/jpeg', buffer: img })
  await expect(res.getByTestId('picker-problema')).toContainText('Máximo 5 fotos de problema por incidencia')
  const after = await folderObjects(prefix)
  expect(after.sort()).toEqual(before.sort()) // el archivo subido se borró
})

test('URL firmada negada al cabo en una obra donde no es miembro', async () => {
  // Obra Z6 sin el cabo, con una incidencia y su foto (subida con el cliente admin)
  const { data: z6 } = await admin.from('projects').insert({ organization_id: ORG, code: 'Z6', name: 'Obra temporal fotos', is_active: true }).select('id').single()
  const { data: inc } = await admin
    .from('incidents')
    .insert({ organization_id: ORG, project_id: z6!.id, folio: 1, occurred_on: '2026-11-20', category: 'CALIDAD', priority: 'NORMAL', status: 'OPEN', title: `${TITLE} Z6`, description: 'Temporal', source: 'panel' })
    .select('id')
    .single()
  z6Path = `${ORG}/${z6!.id}/incidencias/${inc!.id}/${crypto.randomUUID()}.jpg`
  expect((await admin.storage.from('evidencias').upload(z6Path, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' })).error).toBeNull()

  const signIn = async (email: string) => {
    const c = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
    await c.auth.signInWithPassword({ email, password: 'Duspine2026!' })
    return c
  }
  const cabo = await signIn('cabo@duspine.test')
  const denied = await cabo.storage.from('evidencias').createSignedUrl(z6Path, 600)
  expect(denied.data?.signedUrl ?? null).toBeNull()
  expect(denied.error).not.toBeNull()

  // Control: el residente (gestiona) sí obtiene la URL, y la foto no es pública sin firma
  const res = await signIn('residente@duspine.test')
  const ok = await res.storage.from('evidencias').createSignedUrl(z6Path, 600)
  expect(ok.error).toBeNull()
  expect(ok.data!.signedUrl).toContain('token=')
  const publicUrl = `${URL_}/storage/v1/object/public/evidencias/${z6Path}`
  expect((await fetch(publicUrl)).ok).toBe(false)
})
