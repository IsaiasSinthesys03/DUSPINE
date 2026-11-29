import { expect, test } from '@playwright/test'

// Precalentado del servidor de desarrollo (corre antes de todo). En `npm run dev`, la primera visita
// a cada ruta la compila y manda una recarga en caliente a todas las pestañas abiertas; si eso pasa
// a mitad de una acción de otra prueba (comentar, cambiar estado), la acción se pierde. Visitar
// aquí todas las rutas una vez deja todo compilado. En producción no existe ese efecto.
test.setTimeout(240_000)

const ID = '00000000-0000-0000-0000-000000000000' // basta un id cualquiera: lo que se compila es la ruta
const ROUTES = [
  '/dashboard',
  '/dashboard/carga',
  '/dashboard/documentos',
  '/dashboard/asistente',
  '/dashboard/metricas',
  '/dashboard/obras',
  '/dashboard/obras/nueva',
  `/dashboard/obras/${ID}`,
  `/dashboard/obras/${ID}/editar`,
  '/dashboard/incidencias',
  '/dashboard/incidencias/nueva',
  `/dashboard/incidencias/${ID}`,
  `/dashboard/incidencias/${ID}/editar`,
  '/dashboard/avance',
  '/dashboard/notificaciones',
  '/dashboard/equipo',
  '/dashboard/configuracion',
  '/dashboard/perfil',
]

test('compila todas las rutas del panel', async ({ page }) => {
  for (const r of ['/forgot-password', '/reset-password', '/login']) await page.goto(r)
  await page.getByLabel('Correo electrónico').fill('gerente@duspine.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await page.waitForURL(/\/dashboard$/)
  for (const r of ROUTES) {
    const res = await page.goto(r)
    expect(res?.status(), r).toBeLessThan(500)
  }
})
