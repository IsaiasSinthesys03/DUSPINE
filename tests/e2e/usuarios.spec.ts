import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

// Los contextos que abre cada prueba se cierran al terminar (ver incidencias.spec.ts)
const opened: BrowserContext[] = []
const track = async (browser: Browser) => {
  const c = await browser.newContext()
  opened.push(c)
  return c
}
test.afterEach(async () => {
  for (const c of opened.splice(0)) await c.close()
})

// M11 – Usuarios, roles y configuración (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §5).
// Usuario temporal e2e+<marca>@duspine.test y rol "supervisor_e2e". Al terminar se borran y se
// restauran el nombre de la organización y el teléfono del gerente: la base queda como estaba.
test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

process.loadEnvFile('.env.local')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORG = '00000000-0000-0000-0000-000000000001'
const EMAIL = `e2e+${Date.now().toString(36)}@duspine.test`
const NEW_PASSWORD = 'NuevaClave2027'
let tempPassword = ''
let originalOrgName = ''

async function cleanup() {
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    for (const u of data?.users ?? []) {
      if (!/^e2e\+.*@duspine\.test$/.test(u.email ?? '')) continue
      const r = await admin.auth.admin.deleteUser(u.id)
      if (r.error) throw new Error(`No se pudo borrar ${u.email}: ${r.error.message}`)
    }
    if ((data?.users.length ?? 0) < 200) break
  }
  await admin.from('roles').delete().eq('organization_id', ORG).eq('key', 'supervisor_e2e')
  if (originalOrgName) await admin.from('organizations').update({ name: originalOrgName }).eq('id', ORG)
  await admin.from('users').update({ phone: null }).eq('email', 'gerente@duspine.test')
}
test.beforeAll(async () => {
  originalOrgName = (await admin.from('organizations').select('name').eq('id', ORG).single()).data!.name
  await cleanup()
})
test.afterAll(cleanup)

async function login(page: Page, email: string, password = 'Duspine2026!') {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
}
async function as(browser: Browser, email: string, password?: string) {
  const page = await (await track(browser)).newPage()
  await login(page, email, password)
  await page.waitForURL(/\/dashboard/) // el inicio de sesión terminó antes de navegar
  return page
}
const menu = async (page: Page) =>
  (await page.locator('[data-sidebar="content"] [data-sidebar="menu-button"]').allInnerTexts()).map((t) => t.trim()).filter(Boolean)

test('el gerente da de alta a una persona: la contraseña temporal se muestra una sola vez', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await expect(ger).toHaveURL(/\/dashboard$/)
  await ger.goto('/dashboard/equipo')
  await ger.getByRole('button', { name: 'Agregar persona' }).click()
  await ger.getByLabel('Nombre completo*').fill('Usuario de prueba E2E')
  await ger.getByLabel('Correo*').fill(EMAIL)
  await ger.getByLabel('Rol*').selectOption({ label: 'Cabo' })
  await ger.getByRole('checkbox', { name: /^Obra B$/ }).click()
  await ger.getByRole('button', { name: 'Crear cuenta' }).click()
  const pw = ger.getByTestId('temp-password')
  await expect(pw).toBeVisible()
  tempPassword = (await pw.textContent())!.trim()
  expect(tempPassword).toMatch(/^.{12}$/)
  await ger.screenshot({ path: 'test-results/usuarios-temporal.png' })
  await ger.getByRole('button', { name: 'Listo' }).click()

  // Ya no se vuelve a mostrar
  await ger.reload()
  await expect(ger.getByTestId('temp-password')).toHaveCount(0)
  await expect(ger.locator('body')).not.toContainText(tempPassword)
  await expect(ger.getByTestId(`member-${EMAIL}`).getByTestId('member-status')).toHaveText('Activo · contraseña temporal')

  // Correo repetido
  await ger.getByRole('button', { name: 'Agregar persona' }).click()
  await ger.getByLabel('Nombre completo*').fill('Otra persona')
  await ger.getByLabel('Correo*').fill(EMAIL)
  await ger.getByLabel('Rol*').selectOption({ label: 'Cabo' })
  await ger.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(ger.getByRole('dialog').getByRole('alert')).toHaveText('Ya existe un usuario con ese correo')
})

test('el primer inicio de sesión obliga a cambiar la contraseña temporal', async ({ browser }) => {
  const nuevo = await as(browser, EMAIL, tempPassword)
  await expect(nuevo).toHaveURL(/\/dashboard\/perfil\?cambiar=1$/)
  await expect(nuevo.getByTestId('must-change-password')).toBeVisible()
  await nuevo.goto('/dashboard/incidencias') // cualquier página regresa al perfil
  await expect(nuevo).toHaveURL(/\/dashboard\/perfil\?cambiar=1$/)

  await nuevo.getByLabel('Contraseña temporal*', { exact: true }).fill(tempPassword)
  await nuevo.getByLabel('Contraseña nueva*', { exact: true }).fill('corta')
  await nuevo.getByLabel('Confirma la contraseña nueva*').fill('corta')
  await nuevo.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(nuevo.getByTestId('password-form')).toContainText('La contraseña nueva necesita')

  await nuevo.getByLabel('Contraseña nueva*', { exact: true }).fill(NEW_PASSWORD)
  await nuevo.getByLabel('Confirma la contraseña nueva*').fill(NEW_PASSWORD)
  await nuevo.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(nuevo).toHaveURL(/\/dashboard$/)
  expect(await menu(nuevo)).toEqual(['Tablero', 'Obras', 'Incidencias', 'Asistente IA'])

  // La temporal ya no sirve; la nueva sí
  const otra = await (await track(browser)).newPage()
  await login(otra, EMAIL, tempPassword)
  await expect(otra.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos' })).toBeVisible()
})

test('un rol personalizado "Supervisor" cambia el menú y los permisos reales', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/configuracion')
  await ger.getByRole('button', { name: 'Nuevo rol' }).click()
  await ger.getByLabel('Nombre visible*').fill('Supervisor E2E')
  await ger.getByLabel('Clave*').fill('supervisor_e2e')
  await ger.getByRole('button', { name: 'Siguiente' }).click()
  await ger.getByRole('checkbox', { name: 'Gestionar incidencias' }).click()
  await ger.getByRole('checkbox', { name: 'Comentar incidencias' }).click()
  await ger.getByRole('button', { name: 'Siguiente' }).click()
  await expect(ger.getByTestId('role-preview')).toContainText('Tablero')
  await expect(ger.getByTestId('role-preview')).toContainText('Incidencias')
  await expect(ger.getByTestId('role-preview')).not.toContainText('Métricas')
  await ger.getByRole('button', { name: 'Guardar rol' }).click()
  await expect(ger.getByTestId('role-supervisor_e2e')).toContainText('Supervisor E2E')

  await ger.goto('/dashboard/equipo')
  await ger.getByLabel('Rol de Usuario de prueba E2E').selectOption({ label: 'Supervisor E2E' })
  await expect(ger.getByText('Usuario de prueba E2E: rol Supervisor E2E')).toBeVisible()

  const sup = await as(browser, EMAIL, NEW_PASSWORD)
  await expect(sup).toHaveURL(/\/dashboard$/)
  expect(await menu(sup)).toEqual(['Tablero', 'Obras', 'Incidencias'])
  // Gestiona (ve el selector de asignación) pero no ve costos; por URL, métricas negado
  const { data: inc } = await admin.from('incidents').select('id').eq('organization_id', ORG).eq('status', 'OPEN').limit(1).single()
  await sup.goto(`/dashboard/incidencias/${inc!.id}`)
  await expect(sup.getByLabel('Asignado:')).toBeVisible()
  await expect(sup.getByTestId('incident-costs')).toHaveCount(0)
  await sup.goto('/dashboard/metricas')
  await expect(sup.getByText('No tienes permiso para ver esta sección')).toBeVisible()
  // El rol en uso no se borra
  await ger.goto('/dashboard/configuracion')
  await ger.getByTestId('role-supervisor_e2e').getByRole('button', { name: 'Borrar' }).click()
  await expect(ger.getByText(/No se puede borrar: 1 persona tiene el rol Supervisor E2E/)).toBeVisible()
})

test('el gerente no puede quitarse roles.gestionar y no puede desactivarse', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/configuracion')
  await ger.getByTestId('role-gerente').getByRole('button', { name: 'Editar' }).click()
  await ger.getByRole('button', { name: 'Siguiente' }).click()
  await ger.getByRole('checkbox', { name: 'Gestionar roles' }).click()
  await ger.getByRole('button', { name: 'Siguiente' }).click()
  await ger.getByRole('button', { name: 'Guardar rol' }).click()
  await expect(ger.getByRole('dialog')).toContainText('El rol Gerente debe conservar roles.gestionar y equipo.gestionar')

  await ger.goto('/dashboard/equipo')
  const self = ger.getByTestId('member-gerente@duspine.test')
  await expect(self).toContainText('(tú)')
  await expect(self.getByRole('button', { name: 'Desactivar' })).toHaveCount(0)
})

test('desactivar: el usuario ya no puede iniciar sesión; reactivar lo permite', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/equipo')
  await ger.getByTestId(`member-${EMAIL}`).getByRole('button', { name: 'Desactivar' }).click()
  await ger.getByRole('dialog').getByRole('button', { name: 'Desactivar' }).click()
  await expect(ger.getByText('Usuario de prueba E2E desactivado')).toBeVisible()

  const p = await (await track(browser)).newPage()
  await login(p, EMAIL, NEW_PASSWORD)
  await expect(p.getByRole('alert').filter({ hasText: 'Tu cuenta no está activa' })).toBeVisible()
  await expect(p).toHaveURL(/\/login/)
  // Bloqueo también en Supabase Auth
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 })
  const u = data.users.find((x) => x.email === EMAIL)!
  expect(u.banned_until).toBeTruthy()

  await ger.getByText('Mostrar desactivados').click()
  await ger.getByTestId(`member-${EMAIL}`).getByRole('button', { name: 'Reactivar' }).click()
  await ger.getByRole('dialog').getByRole('button', { name: 'Reactivar' }).click()
  await expect(ger.getByText('Usuario de prueba E2E reactivado')).toBeVisible()
  const q = await as(browser, EMAIL, NEW_PASSWORD)
  await expect(q).toHaveURL(/\/dashboard$/)
})

test('organización y perfil se guardan', async ({ browser }) => {
  const ger = await as(browser, 'gerente@duspine.test')
  await ger.goto('/dashboard/configuracion')
  await ger.getByLabel('Nombre de la organización*').fill('Constructora Demo Duspine E2E')
  await ger.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(ger.getByText('Organización guardada')).toBeVisible()
  await ger.reload()
  await expect(ger.locator('[data-sidebar="header"]')).toContainText('Constructora Demo Duspine E2E')

  await ger.goto('/dashboard/perfil')
  await ger.getByLabel('Teléfono').fill('999 123 4567')
  await ger.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(ger.getByText('Perfil guardado')).toBeVisible()
  const { data } = await admin.from('users').select('phone').eq('email', 'gerente@duspine.test').single()
  expect(data!.phone).toBe('999 123 4567')
})

test('al terminar, la base queda como estaba', async () => {
  await cleanup()
  const { data: users } = await admin.from('users').select('email').eq('organization_id', ORG)
  expect(users!.map((u) => u.email).sort()).toEqual(['cabo@duspine.test', 'gerente@duspine.test', 'residente@duspine.test'])
  const { data: roles } = await admin.from('roles').select('key').eq('organization_id', ORG)
  expect(roles!.map((r) => r.key).sort()).toEqual(['cabo', 'gerente', 'residente'])
  expect((await admin.from('organizations').select('name').eq('id', ORG).single()).data!.name).toBe(originalOrgName)
})
