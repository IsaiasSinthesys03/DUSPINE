// Filtros de la lista de incidencias desde la URL (docs/modulos/M8_INCIDENCIAS.md §4.1). Función pura.
import { CATEGORIES, PRIORITIES } from './schemas'
import { INCIDENT_STATUSES, type IncidentStatus } from './transitions'

export type EstadoFilter = 'abiertas' | 'todas' | IncidentStatus
export type IncidentFilters = {
  q: string
  obra: string // clave de obra o ''
  estado: EstadoFilter
  prioridad: '' | (typeof PRIORITIES)[number]
  categoria: '' | (typeof CATEGORIES)[number]
  asignado: '' | 'yo' | 'nadie'
  /** null = no vino en la URL (el valor por omisión depende del rol) */
  mias: boolean | null
  page: number
}

export const PAGE_SIZE = 25

export function parseIncidentFilters(sp: Record<string, string | string[] | undefined>): IncidentFilters {
  const one = (k: string) => {
    const v = sp[k]
    return (Array.isArray(v) ? v[0] : v) ?? ''
  }
  const estado = one('estado')
  const prioridad = one('prioridad')
  const categoria = one('categoria')
  const asignado = one('asignado')
  const mias = one('mias')
  const page = Number.parseInt(one('pagina'), 10)
  return {
    q: one('q').trim().slice(0, 80),
    obra: /^[A-Z0-9]{1,8}$/.test(one('obra')) ? one('obra') : '',
    estado: estado === 'todas' || (INCIDENT_STATUSES as readonly string[]).includes(estado) ? (estado as EstadoFilter) : 'abiertas',
    prioridad: (PRIORITIES as readonly string[]).includes(prioridad) ? (prioridad as IncidentFilters['prioridad']) : '',
    categoria: (CATEGORIES as readonly string[]).includes(categoria) ? (categoria as IncidentFilters['categoria']) : '',
    asignado: asignado === 'yo' || asignado === 'nadie' ? asignado : '',
    mias: mias === '1' ? true : mias === '0' ? false : null,
    page: Number.isFinite(page) && page >= 1 && page <= 1000 ? page : 1,
  }
}

/** "Solo mías" viene marcado por omisión para quien no gestiona (el cabo). */
export function effectiveMias(f: IncidentFilters, canManage: boolean): boolean {
  return f.mias ?? !canManage
}

/** Query string de los filtros (para paginación y enlaces). */
export function filtersToQuery(f: IncidentFilters, overrides: Partial<Record<string, string>> = {}): string {
  const p = new URLSearchParams()
  const set = (k: string, v: string) => v && p.set(k, v)
  set('q', f.q)
  set('obra', f.obra)
  if (f.estado !== 'abiertas') set('estado', f.estado)
  set('prioridad', f.prioridad)
  set('categoria', f.categoria)
  set('asignado', f.asignado)
  if (f.mias !== null) set('mias', f.mias ? '1' : '0')
  if (f.page > 1) set('pagina', String(f.page))
  for (const [k, v] of Object.entries(overrides)) {
    if (v) p.set(k, v)
    else p.delete(k)
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}
