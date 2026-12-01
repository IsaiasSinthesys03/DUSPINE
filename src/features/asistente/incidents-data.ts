import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { getLabelForIncidentType, getLabelForPriority, getLabelForStatus } from '@/lib/enum-labels'
import { normalize } from './normalize'

// Datos del sistema para el asistente: incidencias registradas (docs/08_PLAN_ASISTENTE_V2.md §7, fase 22,
// alcance reducido a incidencias). Las consultas usan la sesión del usuario: la RLS decide qué ve cada
// rol (el cabo, solo sus obras). Los costos no se incluyen.

export type IncidentIntent = {
  /** Código de obra (p. ej. "B") o null = todas las que el usuario puede ver */
  obra: string | null
  estados: string[] | null
  critica: boolean
  /** Fecha mínima de registro (ISO) o null */
  desde: string | null
  /** Folio pedido directamente ("B-23") */
  folio: { obra: string; numero: number } | null
}

export type DataRef = { ref: string; label: string; href: string }
export type IncidentData = { block: string; refs: DataRef[]; total: number }

const FOLIO_RE = /\b([A-Z][A-Z0-9]{0,7})-(\d{1,5})\b/

/** ¿La pregunta es sobre incidencias registradas en el sistema? (conservador: no debe tocar las preguntas de documentos) */
export function isIncidentQuestion(question: string): boolean {
  if (FOLIO_RE.test(question)) return true
  const q = normalize(question)
  return /\bincidencias?\b/.test(q) || /\breportes? de (problemas?|incidencias?)\b/.test(q) || /\bproblemas? registrados?\b/.test(q)
}

/** Hora de la Ciudad de México (UTC−6, sin horario de verano desde 2022). */
function mxDate(offsetDays = 0, from = new Date()): string {
  const d = new Date(from.getTime() - 6 * 3600_000 + offsetDays * 86400_000)
  return d.toISOString().slice(0, 10)
}

export function parseIncidentIntent(question: string, obraDetectada: string | null, now = new Date()): IncidentIntent {
  const q = normalize(question)
  const f = FOLIO_RE.exec(question)
  const folio = f ? { obra: f[1], numero: Number(f[2]) } : null

  let estados: string[] | null = null
  if (/\b(abiertas?|pendientes?|sin resolver|activas?)\b/.test(q)) estados = ['OPEN', 'IN_REVIEW']
  else if (/\ben revision\b/.test(q)) estados = ['IN_REVIEW']
  else if (/\b(cerradas?|resueltas?)\b/.test(q)) estados = ['CLOSED']
  else if (/\brechazadas?\b/.test(q)) estados = ['REJECTED']

  let desde: string | null = null
  if (/\bhoy\b/.test(q)) desde = `${mxDate(0, now)}T00:00:00-06:00`
  else if (/\bayer\b/.test(q)) desde = `${mxDate(-1, now)}T00:00:00-06:00`
  else if (/\besta semana\b/.test(q)) {
    const dow = (new Date(`${mxDate(0, now)}T12:00:00Z`).getUTCDay() + 6) % 7 // lunes = 0
    desde = `${mxDate(-dow, now)}T00:00:00-06:00`
  } else {
    const m = /\bultim[oa]s? (\d{1,2}) dias\b/.exec(q)
    if (m) desde = `${mxDate(-Math.min(30, Number(m[1])), now)}T00:00:00-06:00`
  }

  return { obra: folio?.obra ?? obraDetectada, estados, critica: /\bcriticas?\b/.test(q), desde, folio }
}

const dateMx = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric' })
const quote = (s: string | null | undefined, max: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

type Row = {
  id: string
  folio: number | null
  title: string
  description: string | null
  status: string
  priority: string
  category: string
  occurred_on: string
  created_at: string
  status_reason: string | null
  assigned_to: string | null
  created_by: string | null
  project: { code: string } | null
}

const LIST_LIMIT = 10

/** Consulta las incidencias según la intención y arma el bloque DATOS DEL SISTEMA. Nunca lanza: si falla, devuelve null. */
export async function fetchIncidentData(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  intent: IncidentIntent
): Promise<IncidentData | null> {
  try {
    const { data: projects } = await supabase.from('projects').select('id, code').eq('organization_id', organizationId)
    const projectId = intent.obra ? projects?.find((p) => p.code.toUpperCase() === intent.obra!.toUpperCase())?.id : null
    if (intent.obra && !projectId) return { block: `DATOS DEL SISTEMA:\nNo hay una obra con clave ${intent.obra} (o no tienes acceso a ella).`, refs: [], total: 0 }

    const select = 'id, folio, title, description, status, priority, category, occurred_on, created_at, status_reason, assigned_to, created_by, project:projects(code)'
    let rows: Row[] = []
    let total = 0
    if (intent.folio) {
      const { data } = await supabase.from('incidents').select(select).eq('organization_id', organizationId).eq('project_id', projectId!).eq('folio', intent.folio.numero).limit(1)
      rows = (data ?? []) as unknown as Row[]
      total = rows.length
    } else {
      let qb = supabase.from('incidents').select(select, { count: 'exact' }).eq('organization_id', organizationId)
      if (projectId) qb = qb.eq('project_id', projectId)
      if (intent.estados) qb = qb.in('status', intent.estados)
      if (intent.critica) qb = qb.eq('priority', 'CRITICAL')
      if (intent.desde) qb = qb.gte('created_at', intent.desde)
      const { data, count } = await qb.order('created_at', { ascending: false }).limit(LIST_LIMIT)
      rows = (data ?? []) as unknown as Row[]
      total = count ?? rows.length
    }

    // Nombres de las personas (creó / asignada) y, para un folio, sus últimos comentarios
    const userIds = [...new Set(rows.flatMap((r) => [r.assigned_to, r.created_by]).filter((x): x is string => !!x))]
    let comments: { incident_id: string; body: string; created_at: string; author_id: string }[] = []
    if (intent.folio && rows[0]) {
      const { data } = await supabase.from('incident_comments').select('incident_id, body, created_at, author_id').eq('incident_id', rows[0].id).order('created_at', { ascending: false }).limit(5)
      comments = data ?? []
      userIds.push(...comments.map((c) => c.author_id))
    }
    const { data: users } = userIds.length ? await supabase.from('users').select('id, full_name').in('id', [...new Set(userIds)]) : { data: [] }
    const name = (id: string | null) => (id ? users?.find((u) => u.id === id)?.full_name ?? 'otra persona' : null)

    const filtros = [
      intent.obra ? `obra ${intent.obra}` : 'todas tus obras',
      intent.estados ? `estado ${intent.estados.map(getLabelForStatus).join(' o ')}` : 'cualquier estado',
      intent.critica ? 'solo críticas' : null,
      intent.desde ? `registradas desde el ${dateMx.format(new Date(intent.desde))}` : null,
    ].filter(Boolean)

    const refs: DataRef[] = []
    const lines = rows.map((r, i) => {
      const label = `${r.project?.code ?? '?'}-${r.folio ?? 0}`
      refs.push({ ref: `D${i + 1}`, label: `Incidencia ${label}`, href: `/dashboard/incidencias/${r.id}` })
      const parts = [
        `[D${i + 1}] Incidencia ${label}`,
        getLabelForIncidentType(r.category),
        `prioridad ${getLabelForPriority(r.priority)}`,
        `estado ${getLabelForStatus(r.status)}`,
        `ocurrió el ${dateMx.format(new Date(`${r.occurred_on}T12:00:00Z`))}`,
        `registrada el ${dateMx.format(new Date(r.created_at))}${name(r.created_by) ? ` por ${name(r.created_by)}` : ''}`,
        r.assigned_to ? `asignada a ${name(r.assigned_to)}` : 'sin asignar',
      ]
      let text = `${parts.join(' · ')}\n     Título: "${quote(r.title, 120)}"`
      if (r.description) text += `\n     Descripción: "${quote(r.description, 220)}"`
      if (r.status_reason) text += `\n     Último motivo de estado: "${quote(r.status_reason, 160)}"`
      if (intent.folio && comments.length) {
        text += `\n     Comentarios (del más reciente al más antiguo):`
        for (const c of comments) text += `\n       - ${dateMx.format(new Date(c.created_at))}, ${name(c.author_id)}: "${quote(c.body, 200)}"`
      } else if (intent.folio) text += `\n     Sin comentarios.`
      return text
    })

    const header = `DATOS DEL SISTEMA (incidencias registradas en Duspine; consulta: ${filtros.join(', ')}):`
    const body = rows.length
      ? `Total que cumplen: ${total}${total > rows.length ? ` (se muestran las ${rows.length} más recientes)` : ''}.\n${lines.join('\n')}`
      : 'No hay incidencias que cumplan esos criterios.'
    return { block: `${header}\n${body}`, refs, total }
  } catch {
    return null
  }
}
