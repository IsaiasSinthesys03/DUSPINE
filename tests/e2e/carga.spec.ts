import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { setFiles } from './helpers/files'

// M2 – Carga de datos (docs/modulos/M2_CARGA_DE_DATOS.md §5). Corre contra la base en la nube:
// empieza y termina con "Reiniciar datos de demostración".
test.describe.configure({ mode: 'serial' })

const DEMO = 'data/demo'
const timings: Record<string, number> = {}

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('gerente@duspine.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/dashboard/carga')
}

async function reset(page: Page) {
  await page.getByRole('button', { name: 'Reiniciar datos de demostración' }).click()
  await page.getByLabel('Escribe REINICIAR para confirmar').fill('REINICIAR')
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click()
  await expect(page.getByTestId('hito-summary')).toContainText('Semanas de programa: 0/36')
  await expect(page.getByTestId('hito-summary')).toContainText('Documentos: 0 cargados')
}

/** Sube un CSV, espera la vista previa y carga; devuelve el texto del resultado y el tiempo (ms). */
async function uploadCsv(page: Page, kind: 'programa' | 'incidencias', file: string, expectedPreview: string) {
  const card = page.getByTestId(`csv-card-${kind}`)
  await setFiles(card.locator('input[type=file]'), `${DEMO}/${file}`)
  await expect(card.getByTestId(`preview-${kind}`)).toHaveText(expectedPreview)
  const t0 = Date.now()
  await card.getByRole('button', { name: /^Cargar \d+ filas válidas$/ }).click()
  const result = card.getByTestId(`result-${kind}`)
  await expect(result).toBeVisible()
  const ms = Date.now() - t0
  timings[`${kind}:${file}:${Object.keys(timings).length}`] = ms
  return { text: (await result.textContent())?.trim(), ms }
}

test.beforeEach(async ({ page }) => login(page))

test('reinicio inicial', async ({ page }) => {
  await reset(page)
})

test('programa_obra.csv dos veces: 36 de 36 y deja 36 filas', async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    const r = await uploadCsv(page, 'programa', 'programa_obra.csv', '36 filas detectadas · 36 válidas · 0 con error')
    expect(r.text).toBe('Se cargaron 36 de 36 filas · 0 errores')
    expect(r.ms).toBeLessThan(3000)
  }
  await expect(page.getByTestId('hito-summary')).toContainText('Semanas de programa: 36/36')
})

test('incidencias.csv dos veces: 50 de 50 y deja 50 filas', async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    const r = await uploadCsv(page, 'incidencias', 'incidencias.csv', '50 filas detectadas · 50 válidas · 0 con error')
    expect(r.text).toBe('Se cargaron 50 de 50 filas · 0 errores')
    expect(r.ms).toBeLessThan(3000)
  }
  await expect(page.getByTestId('hito-summary')).toContainText('Incidencias: 50/50')
})

test('programa_obra_con_errores.csv: 32 de 36 y tabla con 4 filas', async ({ page }) => {
  const card = page.getByTestId('csv-card-programa')
  await setFiles(card.locator('input[type=file]'), `${DEMO}/programa_obra_con_errores.csv`)
  await expect(card.getByTestId('preview-programa')).toHaveText('36 filas detectadas · 32 válidas · 4 con error')
  const rows = card.locator('table').last().locator('tbody tr')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('6obraLa obra D no existe')
  await expect(rows.nth(1)).toContainText('10fecha_inicioFecha inválida, usa AAAA-MM-DD')
  await expect(rows.nth(2)).toContainText('17semanaLa semana debe ser un entero entre 1 y 52')
  await expect(rows.nth(3)).toContainText('37avance_realDebe estar entre 0 y 100')
  await card.getByRole('button', { name: 'Cargar 32 filas válidas' }).click()
  await expect(card.getByTestId('result-programa')).toHaveText('Se cargaron 32 de 36 filas · 4 errores')
  await expect(page.getByTestId('hito-summary')).toContainText('Semanas de programa: 36/36')
})

test('incidencias_con_errores.csv: 47 de 50 y 3 errores', async ({ page }) => {
  const r = await uploadCsv(
    page,
    'incidencias',
    'incidencias_con_errores.csv',
    '50 filas detectadas · 47 válidas · 3 con error'
  )
  expect(r.text).toBe('Se cargaron 47 de 50 filas · 3 errores')
  await expect(page.getByTestId('hito-summary')).toContainText('Incidencias: 50/50')
})

test('documentos: .dwg rechazado, obra detectada por prefijo', async ({ page }) => {
  const card = page.getByTestId('documents-card')
  await setFiles(card.locator('input[type=file]'), [
    { name: 'ObraB_Plano_Estructural.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from('dwg') },
    { name: 'ObraA_Prueba_E2E.txt', mimeType: 'text/plain', buffer: Buffer.from('Documento de prueba de la obra A.') },
  ])
  await expect(card).toContainText('Formato no permitido. Solo .pdf y .txt')
  await expect(card.getByLabel('Obra de ObraA_Prueba_E2E.txt')).toHaveValue('A')
  await card.getByRole('button', { name: 'Subir 1 documentos' }).click()
  await expect(card.getByTestId('result-documentos')).toContainText('Se subieron 1 de 1 documentos.')
  await expect(card.getByTestId('rejected-documentos')).toContainText(
    'ObraB_Plano_Estructural.dwg: Formato no permitido. Solo .pdf y .txt'
  )
  await expect(page.getByTestId('hito-summary')).toContainText('1 cargados (0 listos)')
})

test('historial muestra los lotes y reinicio final', async ({ page }) => {
  await expect(page.getByRole('cell', { name: 'programa_obra_con_errores.csv' })).toBeVisible()
  await expect(page.getByRole('button', { name: '4 errores' })).toBeVisible()
  await reset(page)
  if (process.env.TIMINGS_OUT) writeFileSync(process.env.TIMINGS_OUT, JSON.stringify(timings, null, 2))
})
