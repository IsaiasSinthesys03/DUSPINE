import { appendFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// M5 – Asistente IA con Ollama real (docs/modulos/M5_ASISTENTE_IA.md §5).
// Solo corre con OLLAMA_E2E=1. De SOLO LECTURA sobre los datos de la demo (solo agrega métricas).
// Con FALLBACK_E2E=1 corre la prueba del respaldo (requiere OLLAMA_CHAT_MODEL inexistente).
test.describe.configure({ mode: 'serial' })
test.skip(!process.env.OLLAMA_E2E, 'Requiere OLLAMA_E2E=1 y Ollama encendido')
test.setTimeout(5 * 60_000)

const OUT = process.env.ASSISTANT_OUT

async function login(page: Page, email = 'gerente@duspine.test') {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Duspine2026!')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/dashboard/asistente')
}

async function ask(page: Page, question: string, projectCode?: string) {
  if (projectCode) {
    const value = await page.locator('#obra option', { hasText: `${projectCode} · ` }).getAttribute('value')
    await page.locator('#obra').selectOption(value!)
  }
  await page.getByLabel('Pregunta').fill(question)
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Preguntar' }).click()
  const result = page.getByTestId('assistant-result')
  await expect(result.getByTestId('assistant-answer').or(result.getByTestId('assistant-error'))).toBeVisible({ timeout: 150_000 })
  await expect(page.getByRole('button', { name: 'Preguntar' })).toBeEnabled({ timeout: 150_000 })
  const data = {
    pregunta: question,
    obraElegida: projectCode ?? null,
    msUI: Date.now() - t0,
    filtro: await result.getByTestId('assistant-filter').textContent(),
    respuesta: (await result.getByTestId('assistant-answer').textContent().catch(() => null)) ?? null,
    error: (await result.getByTestId('assistant-error').count()) ? await result.getByTestId('assistant-error').textContent() : null,
    respaldo: (await result.getByTestId('fallback-badge').count()) > 0,
    fuentes: await result.getByTestId('assistant-source').allTextContents(),
    tiempos: await result.getByTestId('assistant-timings').textContent(),
    searchMs: Number((await result.getByTestId('search-ms').textContent())!.replace(/[^\d.]/g, '')),
  }
  if (OUT) appendFileSync(OUT, JSON.stringify(data) + '\n')
  return data
}

test.describe('con el modelo', () => {
  test.skip(!!process.env.FALLBACK_E2E, 'Se corre sin FALLBACK_E2E')

  test('3 preguntas de la demo y 2 más (5 en total)', async ({ page }) => {
    await login(page)

    const b = await ask(page, '¿Por qué se atrasó la obra B?')
    expect(b.filtro).toContain('Obra B')
    expect(b.respaldo).toBe(false)
    expect(b.fuentes.length).toBeGreaterThan(0)
    for (const f of b.fuentes) expect(f).toMatch(/ObraB_\S+\.(pdf|txt)/)
    expect(b.respuesta!.toLowerCase()).toMatch(/lluvia|concreto|pilas|estribo|fierreros/)
    expect(b.searchMs).toBeLessThan(200)

    const plan = await ask(page, '¿Cuál es el plan de recuperación de la obra B?')
    expect(plan.filtro).toContain('Obra B')
    expect(plan.fuentes.join(' ')).toContain('ObraB_Reporte_Sem12.pdf')
    expect(plan.respuesta!.toLowerCase()).toContain('segundo turno')
    expect(plan.searchMs).toBeLessThan(200)

    const merida = await ask(page, '¿Qué temperatura hay en Mérida?')
    expect(merida.filtro).toContain('todas las obras')
    expect(merida.respuesta).toContain('No encontré información sobre eso en los documentos cargados')
    expect(merida.searchMs).toBeLessThan(200)

    const c = await ask(page, '¿Cómo va la obra C?')
    expect(c.filtro).toContain('Obra C')
    for (const f of c.fuentes) expect(f).toMatch(/ObraC_/)

    const elegida = await ask(page, '¿Pasaron las pruebas de concreto?', 'C')
    expect(elegida.filtro).toBe('Buscando en: Obra C')
    expect(elegida.fuentes.length).toBeGreaterThan(0)
    for (const f of elegida.fuentes) expect(f).toMatch(/ObraC_/)
  })
})

test.describe('respaldo', () => {
  test.skip(!process.env.FALLBACK_E2E, 'Requiere FALLBACK_E2E=1 y OLLAMA_CHAT_MODEL inexistente')

  test('el modelo no responde: respuesta de respaldo con su insignia y fuentes', async ({ page }) => {
    await login(page)
    const r = await ask(page, '¿Por qué se atrasó la obra B?')
    expect(r.respaldo).toBe(true)
    expect(r.respuesta).toMatch(/^La obra B se atrasó por cuatro causas/)
    // textContent une el nombre y "· página N" sin espacio: se normaliza antes de comparar
    expect(r.fuentes.map((f) => f.replace(/\s*·\s*/g, ' · ').replace(/ver fragmento$/, '').trim())).toEqual([
      '1.ObraB_Bitacora_Sem06.pdf · página 1',
      '2.ObraB_Bitacora_Sem08.pdf · página 1',
      '3.ObraB_Oficio_CambioEstribo.txt · página 1',
    ])
  })
})
