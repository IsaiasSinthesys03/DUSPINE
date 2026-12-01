import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import type { UserContext } from '@/lib/auth/capabilities'
import banco from './asistente/banco.json'
import { fillPlaceholders, grade, summarize, type Calificacion, type Caso, type Respuesta } from './asistente/score'
import type { HistoryTurn } from '@/features/asistente/followup'

// Banco de evaluación del asistente (docs/08_PLAN_ASISTENTE_V2.md §3). Corre el flujo real
// (pipeline.ts: embedding, búsqueda en Supabase y modelo de Ollama) con la sesión de cada usuario de
// prueba y escribe eval-results/eval-asistente-<fecha>.{json,md}. No registra en ai_usage_logs.
// Crea incidencias temporales "Eval: …" en la obra B para los casos de datos y las borra al terminar.
// Uso: npm run eval:asistente   (Ollama encendido y la demo cargada)

process.loadEnvFile('.env.local')
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const PASSWORD = 'Duspine2026!' // usuarios semilla (CLAUDE.md §5)
const RUNS = Number(process.env.EVAL_RUNS || 2)
const ONLY = process.env.EVAL_ONLY ? new RegExp(process.env.EVAL_ONLY) : null
/** EVAL_NO_HISTORY=1 pregunta cada turno solo (como antes de la fase 21), para comparar */
const NO_HISTORY = process.env.EVAL_NO_HISTORY === '1'
const TITLE_PREFIX = 'Eval: '

const admin = createClient<Database>(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
const { runAnswer, runRetrieve } = await import('@/features/asistente/pipeline')
const { mergeSources } = await import('@/features/asistente/context')
const { chatModel, fetchOllamaStatus } = await import('@/lib/ollama')

const folios: Record<string, string> = {}
const sessions = new Map<string, { supabase: SupabaseClient<Database>; ctx: UserContext }>()

function todayMx(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
}

async function cleanup() {
  const org = (await admin.from('organizations').select('id').limit(1).single()).data?.id
  if (org) await admin.from('incidents').delete().eq('organization_id', org).like('title', `${TITLE_PREFIX}%`)
}

async function seed() {
  const { data: b } = await admin.from('projects').select('id, code, organization_id').eq('code', 'B').single()
  const { data: res } = await admin.from('users').select('id').eq('email', 'residente@duspine.test').single()
  if (!b || !res) throw new Error('Falta la obra B o el residente de la semilla')
  const base = { organization_id: b.organization_id, project_id: b.id, occurred_on: todayMx(), status: 'OPEN', source: 'panel', created_by: res.id }
  const { data: crit, error: e1 } = await admin
    .from('incidents')
    .insert({
      ...base,
      category: 'CALIDAD',
      priority: 'CRITICAL',
      title: `${TITLE_PREFIX}fisura en cabezal del estribo poniente`,
      description: 'Fisura de 3 mm detectada en el cabezal del estribo poniente; se apuntala y se pide revisión estructural.',
      estimated_cost: 18500,
    })
    .select('id, folio')
    .single()
  if (e1 || !crit) throw new Error(`No se pudo crear la incidencia temporal: ${e1?.message}`)
  const { error: e2 } = await admin.from('incidents').insert({
    ...base,
    category: 'MATERIAL',
    priority: 'NORMAL',
    title: `${TITLE_PREFIX}retraso en entrega de acero de refuerzo`,
    description: 'El proveedor reprograma la entrega del acero de refuerzo para el lunes.',
    estimated_cost: 4200,
  })
  if (e2) throw new Error(`No se pudo crear la incidencia temporal: ${e2.message}`)
  const { error: e3 } = await admin.from('incidents').update({ updated_at: new Date().toISOString() }).eq('id', crit.id) // la crítica queda como la más reciente
  if (e3) throw new Error(e3.message)
  const { error: e4 } = await admin.from('incident_comments').insert({
    organization_id: b.organization_id,
    incident_id: crit.id,
    author_id: res.id,
    body: 'Se colocó apuntalamiento provisional; la revisión estructural es el jueves.',
  })
  if (e4) throw new Error(`No se pudo crear el comentario temporal: ${e4.message}`)
  folios.critica = `${b.code}-${crit.folio}`
}

async function session(email: string) {
  const cached = sessions.get(email)
  if (cached) return cached
  const supabase = createClient<Database>(URL_, ANON, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD })
  if (error || !data.user) throw new Error(`No se pudo iniciar sesión como ${email}: ${error?.message}`)
  const { data: u, error: e2 } = await supabase
    .from('users')
    .select('id, organization_id, full_name, email, role:roles(key, display_name, capabilities), organization:organizations(name)')
    .eq('id', data.user.id)
    .single()
  if (e2 || !u) throw new Error(`No se pudo leer el contexto de ${email}: ${e2?.message}`)
  const role = u.role as unknown as { key: string; display_name: string; capabilities: string[] }
  const ctx: UserContext = {
    userId: u.id,
    organizationId: u.organization_id,
    organizationName: (u.organization as unknown as { name: string } | null)?.name ?? '',
    fullName: u.full_name,
    email: u.email,
    role: { key: role.key, displayName: role.display_name },
    capabilities: role.capabilities,
    mustChangePassword: false,
  }
  const s = { supabase, ctx }
  sessions.set(email, s)
  return s
}

/** Una pregunta por el flujo de la app: búsqueda y, si hace falta, el modelo. */
async function ask(email: string, question: string, history: HistoryTurn[] = []): Promise<Respuesta & { obra: string | null }> {
  const { supabase, ctx } = await session(email)
  const deps = { supabase, ctx, log: () => undefined }
  const t0 = performance.now()
  const r = await runRetrieve(deps, { question, history })
  if (!r.ok) return { answer: '', error: r.error, documentSources: [], dataRefs: 0, usedFallback: false, noContext: false, searchMs: null, llmMs: null, totalMs: performance.now() - t0, obra: null }
  const obra = r.filter?.code ?? null
  if (r.final) {
    return {
      answer: r.final.answer,
      error: null,
      documentSources: r.sources.map((s) => s.documentName),
      dataRefs: 0,
      usedFallback: r.final.usedFallback,
      noContext: r.final.noContext,
      searchMs: r.timings.searchMs,
      llmMs: null,
      totalMs: performance.now() - t0,
      obra,
    }
  }
  const a = await runAnswer(deps, { question: r.question, chunkIds: r.sources.map((s) => s.chunkId), history })
  if (!a.ok) return { answer: '', error: a.error, documentSources: [], dataRefs: 0, usedFallback: false, noContext: false, searchMs: r.timings.searchMs, llmMs: null, totalMs: performance.now() - t0, obra }
  const sources = mergeSources(r.sources, a.sources)
  return {
    answer: a.answer,
    error: null,
    documentSources: sources.map((s) => s.documentName),
    dataRefs: 0,
    usedFallback: a.usedFallback,
    noContext: a.noContext,
    searchMs: r.timings.searchMs,
    llmMs: a.llmMs,
    totalMs: performance.now() - t0,
    obra,
  }
}

type Ejecucion = { caso: string; categoria: string; corrida: number; turnos: { pregunta: string; respuesta: Respuesta }[]; calificacion: Calificacion }

beforeAll(async () => {
  const status = await fetchOllamaStatus(3000)
  if (status.state !== 'ok') throw new Error(`Ollama no está listo (${status.state}). Ejecuta "ollama serve" y revisa los modelos.`)
  await cleanup()
  await seed()
}, 120_000)
afterAll(cleanup, 120_000)

test('banco de evaluación del asistente', async () => {
  const casos = (banco.casos as Caso[]).filter((c) => !ONLY || ONLY.test(c.id))
  const ejecuciones: Ejecucion[] = []
  const inicio = new Date()

  for (const caso of casos) {
    const c: Caso = {
      ...caso,
      debe_incluir: caso.debe_incluir.map((g) => g.map((v) => fillPlaceholders(v, folios))),
      no_debe_incluir: caso.no_debe_incluir.map((v) => fillPlaceholders(v, folios)),
    }
    for (let corrida = 1; corrida <= RUNS; corrida++) {
      const turnos: Ejecucion['turnos'] = []
      // Fase 21: los turnos llevan la conversación previa, como en la app (antes cada turno iba solo)
      const history: HistoryTurn[] = []
      for (const t of caso.turnos) {
        const pregunta = fillPlaceholders(t, folios)
        const respuesta = await ask(caso.usuario, pregunta, NO_HISTORY ? [] : history.slice(-3))
        turnos.push({ pregunta, respuesta })
        if (respuesta.answer && !respuesta.error) history.push({ question: pregunta, answer: respuesta.answer.slice(0, 600), obra: respuesta.obra })
      }
      const ultima = turnos[turnos.length - 1].respuesta
      ejecuciones.push({ caso: caso.id, categoria: caso.categoria, corrida, turnos, calificacion: grade(c, ultima) })
      const g = ejecuciones[ejecuciones.length - 1].calificacion
      console.log(`${caso.id} #${corrida}: hechos ${g.hechos === null ? '—' : Math.round(g.hechos * 100) + '%'} · ${g.completo ? 'completo' : 'incompleto'}${g.grave.length ? ' · GRAVE: ' + g.grave.join(', ') : ''} · ${g.palabras} palabras · ${Math.round(ultima.llmMs ?? 0)} ms`)
    }
  }

  // Resumen general y por categoría
  const items = ejecuciones.map((e) => ({ g: e.calificacion, r: e.turnos[e.turnos.length - 1].respuesta }))
  const categorias = [...new Set(ejecuciones.map((e) => e.categoria))]
  const porCategoria = Object.fromEntries(categorias.map((cat) => [cat, summarize(items.filter((_, i) => ejecuciones[i].categoria === cat))]))
  const general = summarize(items)
  const inestables = [...new Set(ejecuciones.map((e) => e.caso))].filter((id) => {
    const runs = ejecuciones.filter((e) => e.caso === id).map((e) => e.calificacion)
    return runs.some((r) => Math.abs((r.hechos ?? 0) - (runs[0].hechos ?? 0)) >= 0.34 || r.completo !== runs[0].completo)
  })

  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, (m) => (m === 'T' ? '_' : m === ':' ? '' : '-'))
  // Fuera de test-results/: Playwright vacía esa carpeta al empezar y borraría el reporte
  const dir = 'eval-results'
  mkdirSync(dir, { recursive: true })
  const meta = { inicio: inicio.toISOString(), fin: new Date().toISOString(), modelo: chatModel(), corridas: RUNS, folios, version_prompt: process.env.EVAL_LABEL || 'v1 (M5 §3.3)' }
  writeFileSync(join(dir, `eval-asistente-${stamp}.json`), JSON.stringify({ meta, general, porCategoria, inestables, ejecuciones }, null, 2))

  const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)} %`)
  const frac = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((a / b) * 100)} %)` : '—')
  const ms = (n: number | null) => (n === null ? '—' : `${Math.round(n).toLocaleString('es-MX')} ms`)
  const fila = (nombre: string, s: ReturnType<typeof summarize>) =>
    `| ${nombre} | ${s.casos} | ${pct(s.hechos)} | ${pct(s.completos)} | ${s.graves} | ${frac(s.sinInfo.aciertos, s.sinInfo.total)} | ${frac(s.citas.validas, s.citas.total)} | ${frac(s.fuentes.correctas, s.fuentes.total)} | ${s.palabrasMediana ?? '—'} | ${ms(s.modeloMs.mediana)} / ${ms(s.modeloMs.p95)} |`
  const md = [
    `# Evaluación del asistente · ${meta.inicio.slice(0, 16).replace('T', ' ')} UTC`,
    '',
    `Modelo: \`${meta.modelo}\` · prompt ${meta.version_prompt} · ${RUNS} corridas por caso · folio temporal crítico: ${folios.critica ?? '—'}`,
    '',
    '| Categoría | Ejecuciones | Hechos cubiertos | Casos completos | Errores graves | Sin información correcto | Citas válidas | Fuentes correctas | Palabras (mediana) | Modelo mediana / p95 |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...categorias.map((cat) => fila(cat, porCategoria[cat])),
    fila('**Total**', general),
    '',
    `Búsqueda (\`search_ms\`): mediana ${ms(general.busquedaMs.mediana)} · p95 ${ms(general.busquedaMs.p95)} · máximo ${ms(general.busquedaMs.max)}`,
    '',
    `Casos inestables (las corridas difieren): ${inestables.length ? inestables.join(', ') : 'ninguno'}`,
    '',
    '## Por caso',
    '',
    '| Caso | Hechos (por corrida) | Completo | Graves | Palabras | Respuesta (corrida 1, recortada) |',
    '|---|---|---|---|---|---|',
    ...[...new Set(ejecuciones.map((e) => e.caso))].map((id) => {
      const runs = ejecuciones.filter((e) => e.caso === id)
      const r1 = runs[0].turnos[runs[0].turnos.length - 1].respuesta
      const texto = (r1.error ? `ERROR: ${r1.error}` : r1.answer).replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 160)
      return `| ${id} | ${runs.map((r) => pct(r.calificacion.hechos)).join(' · ')} | ${runs.filter((r) => r.calificacion.completo).length}/${runs.length} | ${[...new Set(runs.flatMap((r) => r.calificacion.grave))].join(', ') || '—'} | ${runs.map((r) => r.calificacion.palabras).join(' · ')} | ${texto} |`
    }),
    '',
  ].join('\n')
  writeFileSync(join(dir, `eval-asistente-${stamp}.md`), md)
  console.log(`\nReporte: ${join(dir, `eval-asistente-${stamp}.md`)}`)

  expect(ejecuciones.length).toBe(casos.length * RUNS)
}, 4 * 60 * 60_000)
