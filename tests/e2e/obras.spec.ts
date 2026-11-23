import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

// M7 – Obras y equipo por obra (docs/modulos/M7_OBRAS_Y_EQUIPO.md §5).
// Usa la obra temporal Z9 (se borra antes y después con el cliente admin). No modifica A, B ni C.
test.describe.configure({ mode: 'serial' })

process.loadEnvFile('.env.local')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const ORG = '00000000-0000-0000-0000-000000000001'
const CODE = 'Z9'

async function deleteZ9() {
  await admin.from('projects').delete().eq('organization_id', ORG).eq('code', CODE)
}
test.beforeAll(deleteZ9)
test.afterAll(deleteZ9)

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('gerente: crear, validar clave repetida, editar y ver Z9 en el tablero como "Sin programa"', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  await page.getByRole('link', { name: 'Obras', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard\/obras$/)
  await page.getByRole('link', { name: 'Nueva obra' }).click()

  await page.getByLabel('Clave*').fill('z9')
  await page.getByLabel('Nombre*').fill('Bodega temporal E2E')
  await page.getByLabel('Fase').selectOption('CIMENTACION')
  await page.getByLabel('Contingencia (MXN)').fill('250000')
  await page.getByRole('button', { name: 'Guardar obra' }).click()
  await expect(page).toHaveURL(/\/dashboard\/obras\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Z9 · Bodega temporal E2E' })).toBeVisible()
  await expect(page.getByText('Fase: Cimentación')).toBeVisible()
  await expect(page.getByTestId('cost-contingency')).toContainText('$250,000.00')
  const detailUrl = page.url()

  // Clave repetida
  await page.goto('/dashboard/obras/nueva')
  await page.getByLabel('Clave*').fill('Z9')
  await page.getByLabel('Nombre*').fill('Otra obra')
  await page.getByRole('button', { name: 'Guardar obra' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Ya existe una obra con la clave Z9' })).toBeVisible()

  // Validación en el navegador: fin antes del inicio
  await page.getByLabel('Clave*').fill('Z8X')
  await page.getByLabel('Inicio').fill('2026-12-01')
  await page.getByLabel('Fin').fill('2026-11-01')
  await page.getByRole('button', { name: 'Guardar obra' }).click()
  await expect(page.getByText('La fecha de fin debe ser igual o posterior al inicio')).toBeVisible()

  // Editar: la clave no es editable
  await page.goto(detailUrl)
  await page.getByRole('link', { name: 'Editar obra' }).click()
  await expect(page.getByTestId('project-code')).toHaveText('Z9')
  await expect(page.getByLabel('Clave*')).toHaveCount(0)
  await page.getByLabel('Nombre*').fill('Bodega temporal E2E editada')
  await page.getByRole('button', { name: 'Guardar obra' }).click()
  await expect(page.getByRole('heading', { name: 'Z9 · Bodega temporal E2E editada' })).toBeVisible()

  // Tablero: aparece sin programa
  await page.goto('/dashboard')
  await expect(page.getByTestId('risk-row-Z9')).toContainText('Sin programa')
})

test('gerente: asignar y quitar personas del equipo de Z9', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  await page.goto('/dashboard/obras?q=Z9')
  await page.getByTestId('project-row-Z9').getByRole('link').click()
  await page.getByRole('tab', { name: /Equipo/ }).click()
  await expect(page.getByText('0 personas en la obra Z9')).toBeVisible()

  await page.getByRole('button', { name: 'Asignar personas' }).click()
  await page.getByRole('checkbox', { name: /Asignar a Luis Canul/ }).click()
  await page.getByRole('button', { name: /^Asignar 1$/ }).click()
  await expect(page.getByText('1 persona en la obra Z9')).toBeVisible()
  await expect(page.getByTestId('team-member')).toContainText('Luis Canul (Cabo)')

  await page.getByTestId('team-member').getByRole('button', { name: 'Quitar' }).click()
  await page.getByRole('button', { name: 'Quitar', exact: true }).last().click()
  await expect(page.getByText('0 personas en la obra Z9')).toBeVisible()
})

test('gerente: desactivar Z9 la quita del tablero; reactivar la regresa; queda inactiva', async ({ page }) => {
  await login(page, 'gerente@duspine.test')
  await page.goto('/dashboard/obras?q=Z9')
  await page.getByTestId('project-row-Z9').getByRole('link').click()
  await page.getByRole('link', { name: 'Editar obra' }).click()
  await expect(page).toHaveURL(/\/editar$/)
  const editUrl = page.url()

  await page.getByRole('button', { name: 'Desactivar obra' }).click()
  await page.getByRole('button', { name: 'Desactivar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Reactivar obra' })).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByTestId('risk-row-Z9')).toHaveCount(0)
  await page.goto('/dashboard/obras')
  await expect(page.getByTestId('project-row-Z9')).toHaveCount(0)
  await page.goto('/dashboard/obras?estado=inactivas')
  await expect(page.getByTestId('project-row-Z9')).toContainText('Inactiva')

  await page.goto(editUrl)
  await page.getByRole('button', { name: 'Reactivar obra' }).click()
  await expect(page.getByRole('button', { name: 'Desactivar obra' })).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByTestId('risk-row-Z9')).toBeVisible()

  await page.goto(editUrl)
  await page.getByRole('button', { name: 'Desactivar obra' }).click()
  await page.getByRole('button', { name: 'Desactivar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Reactivar obra' })).toBeVisible()
})

test('costos de B: "Costo estimado en riesgo" = suma de costo estimado de sus incidencias abiertas', async ({ page }) => {
  const { data: b } = await admin.from('projects').select('id').eq('organization_id', ORG).eq('code', 'B').single()
  const { data: open } = await admin.from('incidents').select('estimated_cost').eq('project_id', b!.id).in('status', ['OPEN', 'IN_REVIEW'])
  const expected = open!.reduce((s, i) => s + Number(i.estimated_cost), 0)
  const text = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 }).format(expected)

  await login(page, 'gerente@duspine.test')
  await page.goto(`/dashboard/obras/${b!.id}`)
  await expect(page.getByTestId('cost-at-risk')).toContainText(text)
})

for (const email of ['residente@duspine.test', 'cabo@duspine.test']) {
  test(`${email}: ve la lista, sin "Nueva obra" ni "Editar obra"; por URL ve "No tienes permiso"`, async ({ page }) => {
    await login(page, email)
    await page.goto('/dashboard/obras')
    await expect(page.getByTestId('project-row-B')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Nueva obra' })).toHaveCount(0)
    await page.getByTestId('project-row-B').getByRole('link').click()
    await expect(page.getByRole('link', { name: 'Editar obra' })).toHaveCount(0)
    // El cabo no ve costos (RF-M8-12); el residente sí
    await expect(page.getByTestId('cost-cards')).toHaveCount(email.startsWith('cabo') ? 0 : 1)
    await page.goto('/dashboard/obras/nueva')
    await expect(page.getByText('No tienes permiso para ver esta sección')).toBeVisible()
  })
}

test('375 px: la lista se ve como tarjetas y el formulario no tiene desplazamiento horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page, 'gerente@duspine.test')
  await page.goto('/dashboard/obras')
  await expect(page.getByTestId('projects-cards')).toBeVisible()
  await expect(page.getByTestId('projects-table')).toBeHidden()
  await expect(page.getByTestId('project-card-B')).toContainText('En riesgo')
  expect(await noHorizontalScroll(page)).toBe(true)
  await page.screenshot({ path: 'test-results/obras-375.png', fullPage: true })

  await page.goto('/dashboard/obras/nueva')
  await expect(page.getByTestId('project-form')).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await page.screenshot({ path: 'test-results/obra-nueva-375.png', fullPage: true })
})
