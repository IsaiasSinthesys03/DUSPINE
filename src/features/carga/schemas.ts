import { z } from 'zod'
import { INCIDENT_PRIORITIES, INCIDENT_STATUSES, INCIDENT_TYPES } from './config'

// Esquemas zod de una fila de CSV: reciben strings (ya recortados) y devuelven tipos limpios.
// Cada columna reporta su propio mensaje en español; la ruta del error es el nombre de la columna.

const DECIMAL = /^\d+(\.\d+)?$/
const MONEY = /^\d+(\.\d{1,2})?$/
const INTEGER = /^\d+$/
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

const projectCode = (validCodes: string[]) =>
  z
    .string()
    .transform((v) => v.toUpperCase())
    .superRefine((v, ctx) => {
      if (!validCodes.includes(v)) {
        ctx.addIssue({ code: 'custom', message: v ? `La obra ${v} no existe` : 'Falta la obra' })
      }
    })

const isoDate = z.string().refine(isValidIsoDate, 'Fecha inválida, usa AAAA-MM-DD')

const percent = z
  .string()
  .refine((v) => DECIMAL.test(v) && Number(v) <= 100, 'Debe estar entre 0 y 100')
  .transform(Number)

export const scheduleRowSchema = (validCodes: string[]) =>
  z.object({
    obra: projectCode(validCodes),
    semana: z
      .string()
      .refine((v) => INTEGER.test(v) && Number(v) >= 1 && Number(v) <= 52, 'La semana debe ser un entero entre 1 y 52')
      .transform(Number),
    fecha_inicio: isoDate,
    avance_planeado: percent,
    // Vacío = la semana aún no ocurre
    avance_real: z
      .string()
      .refine((v) => v === '' || (DECIMAL.test(v) && Number(v) <= 100), 'Debe estar entre 0 y 100')
      .transform((v) => (v === '' ? null : Number(v))),
  })

export const incidentRowSchema = (validCodes: string[]) =>
  z.object({
    obra: projectCode(validCodes),
    fecha: isoDate,
    tipo: z
      .string()
      .transform((v) => v.toUpperCase())
      .pipe(
        z.enum(INCIDENT_TYPES, {
          error: 'Tipo no válido. Usa: MATERIAL, CLIMA, SEGURIDAD, CALIDAD, PROYECTO o MANO_DE_OBRA',
        })
      ),
    prioridad: z
      .string()
      .transform((v) => v.toUpperCase())
      .pipe(z.enum(INCIDENT_PRIORITIES, { error: 'Prioridad no válida' })),
    estado: z
      .string()
      .transform((v) => v.toUpperCase())
      .pipe(z.enum(INCIDENT_STATUSES, { error: 'Estado no válido' })),
    titulo: z
      .string()
      .refine((v) => v.length >= 3 && v.length <= 120, 'El título debe tener entre 3 y 120 caracteres'),
    descripcion: z.string().max(1000, 'La descripción supera 1000 caracteres'),
    costo_estimado: z
      .string()
      .refine((v) => MONEY.test(v), 'El costo debe ser un número mayor o igual a 0')
      .transform(Number),
  })

export type ScheduleRow = {
  fila: number
  code: string
  week: number
  weekStart: string
  plannedProgress: number
  actualProgress: number | null
}

export type IncidentRow = {
  fila: number
  code: string
  occurredOn: string
  category: (typeof INCIDENT_TYPES)[number]
  priority: (typeof INCIDENT_PRIORITIES)[number]
  status: (typeof INCIDENT_STATUSES)[number]
  title: string
  description: string
  estimatedCost: number
}
