// Validación de incidencias del panel (docs/modulos/M8_INCIDENCIAS.md §3.1). Funciones puras.
import { z } from 'zod'
import { INCIDENT_STATUSES } from './transitions'

export const CATEGORIES = ['MATERIAL', 'CLIMA', 'SEGURIDAD', 'CALIDAD', 'PROYECTO', 'MANO_DE_OBRA'] as const
export const PRIORITIES = ['NORMAL', 'CRITICAL'] as const

/** Fecha de hoy (AAAA-MM-DD) en la Ciudad de México. */
export function todayMx(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)

const occurredOn = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Fecha inválida')
  .refine((s) => s <= todayMx(), 'La fecha no puede ser futura')

const money = z.coerce.number({ error: 'Escribe un número' }).min(0, 'No puede ser negativo').max(9_999_999_999, 'Monto demasiado grande')

const editable = {
  category: z.enum(CATEGORIES, { error: 'Elige la categoría' }),
  priority: z.enum(PRIORITIES, { error: 'Elige la prioridad' }),
  title: z.string().trim().min(3, 'Escribe al menos 3 caracteres').max(120, 'Máximo 120 caracteres'),
  description: z.string().trim().min(1, 'Escribe la descripción').max(1000, 'Máximo 1000 caracteres'),
  occurredOn,
  locationNote: z.preprocess(emptyToUndefined, z.string().trim().max(120, 'Máximo 120 caracteres').optional()),
}

export const incidentCreateSchema = z.object({
  projectId: z.guid({ error: 'Elige la obra' }),
  ...editable,
  /** Solo lo captura quien gestiona; para los demás se ignora en el servidor. */
  estimatedCost: z.preprocess(emptyToUndefined, money.optional()),
})

export const incidentEditSchema = z.object(editable)

export const statusChangeSchema = z.object({
  to: z.enum(INCIDENT_STATUSES),
  reason: z.preprocess(emptyToUndefined, z.string().trim().min(5, 'Escribe al menos 5 caracteres').max(500, 'Máximo 500 caracteres').optional()),
  actualCost: z.preprocess(emptyToUndefined, money.optional()),
})

export const costSchema = z.object({
  estimatedCost: money,
  actualCost: z.preprocess(emptyToUndefined, money.optional()),
})

export const commentSchema = z.string().trim().min(1, 'Escribe un comentario').max(1000, 'Máximo 1000 caracteres')

export type IncidentCreateInput = z.input<typeof incidentCreateSchema>
export type IncidentCreate = z.output<typeof incidentCreateSchema>
export type IncidentEdit = z.output<typeof incidentEditSchema>

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    if (!out[key]) out[key] = issue.message
  }
  return out
}
