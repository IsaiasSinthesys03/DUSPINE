import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { setFiles } from './helpers/files'

// Cortes de red durante la demo (carga y asistente): mensaje claro "Sin conexión con la base de
// datos, reintenta." en lugar de un error genérico o mandar al login. Solo lectura: las llamadas
// cortadas no llegan al servidor, así que no cambia ningún dato.
const NO_DB = 'Sin conexión con la base de datos, reintenta.'

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('gerente@duspine.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

/** Corta (aborta) las llamadas a acciones del servidor de la página indicada. */
async function cutActions(page: Page, path: string) {
  await page.route(`**${path}`, (route) =>
    route.request().method() === 'POST' && route.request().headers()['next-action']
      ? route.abort('internetdisconnected')
      : route.continue()
  )
}

test('carga: la vista previa de un CSV sin red muestra el mensaje de conexión', async ({ page }) => {
  await login(page)
  await page.goto('/dashboard/carga')
  await cutActions(page, '/dashboard/carga')
  const card = page.getByTestId('csv-card-programa')
  await setFiles(card.locator('input[type=file]'), join('data', 'demo', 'programa_obra.csv'))
  await expect(card).toContainText(NO_DB)
  await expect(page).toHaveURL(/\/dashboard\/carga$/) // no manda al login
})

test('asistente: una pregunta sin red muestra el mensaje de conexión', async ({ page }) => {
  await login(page)
  await page.goto('/dashboard/asistente')
  await cutActions(page, '/dashboard/asistente')
  await page.getByLabel('Pregunta').fill('¿Por qué se atrasó la obra B?')
  await page.getByRole('button', { name: 'Preguntar' }).click()
  await expect(page.getByTestId('assistant-error')).toHaveText(NO_DB)
  await expect(page).toHaveURL(/\/dashboard\/asistente$/)
})
