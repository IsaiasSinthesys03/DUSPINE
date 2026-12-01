// Calificador del banco de evaluación del asistente (docs/08_PLAN_ASISTENTE_V2.md §3.3).
// Funciones puras: no leen archivos ni la base. Se prueban en tests/unit/eval-score.test.ts.

export const NO_INFO_PHRASE = 'No encontré información sobre eso en los documentos cargados.'

export type Categoria = 'documentos' | 'detalle' | 'datos' | 'seguimiento' | 'fuera_de_tema' | 'permisos'

export type Caso = {
  id: string
  categoria: Categoria
  usuario: string
  turnos: string[]
  debe_incluir: string[][]
  no_debe_incluir: string[]
  /** documentos: regex que deben cumplir todas las fuentes (null = no se revisa); datos: true = debe citar datos del sistema, false/null = no se revisa */
  fuentes_esperadas: { documentos: string | null; datos: boolean | null }
  /** true = debe responder la frase fija; false = no debe; null = no se revisa */
  sin_informacion: boolean | null
  palabras_min?: number
}

/** Lo que devolvió el asistente en el último turno del caso. */
export type Respuesta = {
  answer: string
  error: string | null
  documentSources: string[]
  dataRefs: number
  usedFallback: boolean
  noContext: boolean
  searchMs: number | null
  llmMs: number | null
  totalMs: number
}

export type Calificacion = {
  hechos: number | null // fracción de grupos cubiertos (null si el caso no tiene grupos)
  completo: boolean
  grave: string[] // textos prohibidos encontrados
  sinInfoCorrecto: boolean | null
  citas: { total: number; validas: number }
  fuentesCorrectas: boolean | null
  palabras: number
}

/** Minúsculas, sin acentos, espacios simples (incluye el espacio duro). Conserva dígitos y signos. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ /g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function contains(text: string, needle: string): boolean {
  return normalizeText(text).includes(normalizeText(needle))
}

export function countWords(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

/** Marcadores de cita: [1], [2], [D1] … Devuelve cuántos hay y cuántos apuntan a una fuente que existe. */
export function citations(answer: string, docSources: number, dataRefs: number): { total: number; validas: number } {
  let total = 0
  let validas = 0
  for (const m of answer.matchAll(/\[(D?)(\d+)\]/gi)) {
    total++
    const n = Number(m[2])
    const max = m[1] ? dataRefs : docSources
    if (n >= 1 && n <= max) validas++
  }
  return { total, validas }
}

/** Reemplaza {{folio:clave}} por el folio real (p. ej. B-51). */
export function fillPlaceholders(text: string, folios: Record<string, string>): string {
  return text.replace(/\{\{folio:([a-z_]+)\}\}/g, (_, key: string) => folios[key] ?? `{{folio:${key}}}`)
}

export function grade(caso: Caso, r: Respuesta): Calificacion {
  const answer = r.error ? '' : r.answer
  const groups = caso.debe_incluir
  const covered = groups.filter((g) => g.some((v) => contains(answer, v))).length
  const hechos = groups.length ? covered / groups.length : null
  const grave = caso.no_debe_incluir.filter((v) => contains(answer, v))
  const isNoInfo = normalizeText(answer) === normalizeText(NO_INFO_PHRASE)
  const sinInfoCorrecto = caso.sin_informacion === null ? null : caso.sin_informacion === isNoInfo && !r.error
  const citas = citations(answer, r.documentSources.length, r.dataRefs)

  let fuentesCorrectas: boolean | null = null
  const fe = caso.fuentes_esperadas
  if (fe.documentos !== null || fe.datos === true) {
    const re = fe.documentos ? new RegExp(fe.documentos) : null
    const docsOk = re ? r.documentSources.length > 0 && r.documentSources.every((s) => re.test(s)) : true
    const datosOk = fe.datos === true ? r.dataRefs > 0 : true
    fuentesCorrectas = !r.error && docsOk && datosOk
  }

  const palabras = countWords(answer)
  const minOk = caso.palabras_min ? palabras >= caso.palabras_min : true
  const completo =
    !r.error &&
    grave.length === 0 &&
    (hechos === null || hechos === 1) &&
    (sinInfoCorrecto === null || sinInfoCorrecto) &&
    minOk

  return { hechos, completo, grave, sinInfoCorrecto, citas, fuentesCorrectas, palabras }
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Percentil por rango más cercano (p entre 0 y 100). */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))
  return s[idx]
}

export type Resumen = {
  casos: number
  hechos: number | null // promedio de fracciones (0–1)
  completos: number // fracción de casos completos
  graves: number // casos con al menos un texto prohibido
  sinInfo: { aciertos: number; total: number }
  citas: { validas: number; total: number }
  fuentes: { correctas: number; total: number }
  palabrasMediana: number | null
  busquedaMs: { mediana: number | null; p95: number | null; max: number | null }
  modeloMs: { mediana: number | null; p95: number | null }
}

/** Resume un conjunto de calificaciones (una por ejecución de caso). */
export function summarize(items: { g: Calificacion; r: Respuesta }[]): Resumen {
  const hechos = items.map((i) => i.g.hechos).filter((h): h is number => h !== null)
  const sinInfo = items.filter((i) => i.g.sinInfoCorrecto !== null)
  const fuentes = items.filter((i) => i.g.fuentesCorrectas !== null)
  const search = items.map((i) => i.r.searchMs).filter((v): v is number => v !== null && v > 0)
  const llm = items.map((i) => i.r.llmMs).filter((v): v is number => v !== null)
  return {
    casos: items.length,
    hechos: hechos.length ? hechos.reduce((a, b) => a + b, 0) / hechos.length : null,
    completos: items.length ? items.filter((i) => i.g.completo).length / items.length : 0,
    graves: items.filter((i) => i.g.grave.length > 0).length,
    sinInfo: { aciertos: sinInfo.filter((i) => i.g.sinInfoCorrecto).length, total: sinInfo.length },
    citas: items.reduce((acc, i) => ({ validas: acc.validas + i.g.citas.validas, total: acc.total + i.g.citas.total }), { validas: 0, total: 0 }),
    fuentes: { correctas: fuentes.filter((i) => i.g.fuentesCorrectas).length, total: fuentes.length },
    palabrasMediana: median(items.filter((i) => !i.r.error).map((i) => i.g.palabras)),
    busquedaMs: { mediana: median(search), p95: percentile(search, 95), max: search.length ? Math.max(...search) : null },
    modeloMs: { mediana: median(llm), p95: percentile(llm, 95) },
  }
}
