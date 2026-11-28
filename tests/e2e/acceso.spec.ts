import { expect, test, type Page } from '@playwright/test'

// M1 – Acceso y navegación (docs/modulos/M1_ACCESO_Y_NAVEGACION.md §6 y §7)
const PASSWORD = 'Duspine2026!'
const ALL_ITEMS = ['Tablero', 'Obras', 'Incidencias', 'Avance', 'Carga de datos', 'Documentos', 'Asistente IA', 'Métricas', 'Equipo', 'Configuración']

async function login(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
}

// Textos de los ítems del menú principal (zona de contenido del sidebar)
async function menuItems(page: Page) {
  const buttons = page.locator('[data-sidebar="content"] [data-sidebar="menu-button"]')
  await expect(buttons.first()).toBeVisible()
  return (await buttons.allInnerTexts()).map((t) => t.trim()).filter(Boolean)
}

const USERS = [
  { email: 'gerente@duspine.test', items: ALL_ITEMS, role: 'Gerente' },
  { email: 'residente@duspine.test', items: ALL_ITEMS.filter((i) => i !== 'Equipo' && i !== 'Configuración'), role: 'Residente' },
  { email: 'cabo@duspine.test', items: ['Tablero', 'Obras', 'Incidencias', 'Asistente IA'], role: 'Cabo' },
]

for (const u of USERS) {
  test(`${u.email} inicia sesión y ve su menú`, async ({ page }) => {
    await page.goto('/login')
    await login(page, u.email)
    await expect(page).toHaveURL(/\/dashboard$/)
    expect(await menuItems(page)).toEqual(u.items)
    await expect(page.locator('[data-sidebar="footer"]')).toContainText(u.role)
  })
}

test('sin sesión, /dashboard/carga lleva al login y después de entrar vuelve ahí', async ({ page }) => {
  await page.goto('/dashboard/carga')
  await expect(page).toHaveURL(/\/login\?redirect=%2Fdashboard%2Fcarga$/)
  await login(page, 'gerente@duspine.test')
  await expect(page).toHaveURL(/\/dashboard\/carga$/)
  await expect(page.getByRole('heading', { name: 'Carga de datos' })).toBeVisible()
})

test('el cabo que abre /dashboard/carga por URL ve "No tienes permiso"', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'cabo@duspine.test')
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/dashboard/carga')
  await expect(page.getByText('No tienes permiso para ver esta sección')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Volver al tablero' })).toBeVisible()
})

test('credenciales incorrectas muestran el error sin recargar la página', async ({ page }) => {
  await page.goto('/login')
  // Marca en window: si la página se recargara, desaparecería
  await page.evaluate(() => ((window as unknown as { __sinRecarga: boolean }).__sinRecarga = true))
  await login(page, 'gerente@duspine.test', 'ContraseñaMala1')
  // Next.js agrega su propio role="alert" vacío (anunciador de rutas): se filtra por texto
  await expect(page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __sinRecarga?: boolean }).__sinRecarga)).toBe(true)
  await expect(page.getByLabel('Correo electrónico')).toHaveValue('gerente@duspine.test')
})

test('la insignia de Ollama aparece en el header', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'gerente@duspine.test')
  await expect(page.getByRole('status').filter({ hasText: /IA local activa|Falta modelo|Ollama apagado/ })).toBeVisible()
})
