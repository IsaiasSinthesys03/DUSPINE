// Metas del Hito 1 y límites de carga (docs/modulos/M2_CARGA_DE_DATOS.md)

export const META_SEMANAS = 36
export const META_INCIDENCIAS = 50
export const META_DOCUMENTOS = 25

export const MAX_CSV_BYTES = 2 * 1024 * 1024
export const MAX_CSV_ROWS = 1000
export const UPSERT_BATCH_SIZE = 100

export const MAX_DOC_BYTES = 10 * 1024 * 1024
export const MAX_DOCS_PER_UPLOAD = 30
export const MAX_DOC_NAME_LENGTH = 120
export const STORAGE_BUCKET = 'documentos'
/** Bucket privado de fotos de evidencia y de avance (docs/modulos/M9_EVIDENCIA_FOTOS.md). */
export const EVIDENCE_BUCKET = 'evidencias'

export const SCHEDULE_COLUMNS = ['obra', 'semana', 'fecha_inicio', 'avance_planeado', 'avance_real'] as const
export const INCIDENT_COLUMNS = [
  'obra',
  'fecha',
  'tipo',
  'prioridad',
  'estado',
  'titulo',
  'descripcion',
  'costo_estimado',
] as const

export const INCIDENT_TYPES = ['MATERIAL', 'CLIMA', 'SEGURIDAD', 'CALIDAD', 'PROYECTO', 'MANO_DE_OBRA'] as const
export const INCIDENT_PRIORITIES = ['NORMAL', 'CRITICAL'] as const
export const INCIDENT_STATUSES = ['OPEN', 'IN_REVIEW', 'CLOSED'] as const

/** Plantillas que descarga el botón "Descargar plantilla". */
export const CSV_TEMPLATES = {
  programa: `${SCHEDULE_COLUMNS.join(',')}\nA,1,2026-08-03,3,3\n`,
  incidencias: `${INCIDENT_COLUMNS.join(',')}\nA,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante de block,"Faltaron 200 blocks, se pidió reposición",3200.00\n`,
} as const

/** Mensaje canónico del resultado de una carga de CSV. */
export function importResultMessage(cargadas: number, total: number, errores: number, conservadas = 0): string {
  const base = `Se cargaron ${cargadas} de ${total} filas · ${errores} errores`
  // Solo se agrega si hay semanas capturadas en el panel: tras un reinicio el texto del Hito 1 no cambia
  if (conservadas === 1) return `${base} · Se conservó 1 semana capturada en el panel`
  return conservadas > 1 ? `${base} · Se conservaron ${conservadas} semanas capturadas en el panel` : base
}
