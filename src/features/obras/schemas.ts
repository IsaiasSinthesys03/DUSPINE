// Validación de obras (docs/modulos/M7_OBRAS_Y_EQUIPO.md §4). Funciones puras.
import { z } from 'zod'

export const PHASES = ['PRELIMINARES', 'CIMENTACION', 'ESTRUCTURA', 'INSTALACIONES', 'ACABADOS', 'ENTREGA'] as const
export type Phase = (typeof PHASES)[number]

export const PHASE_LABELS: Record<Phase, string> = {
  PRELIMINARES: 'Preliminares',
  CIMENTACION: 'Cimentación',
  ESTRUCTURA: 'Estructura',
  INSTALACIONES: 'Instalaciones',
  ACABADOS: 'Acabados',
  ENTREGA: 'Entrega',
}

export const phaseLabel = (p: string | null | undefined) => (p && p in PHASE_LABELS ? PHASE_LABELS[p as Phase] : '—')

// Cadena vacía → undefined (los campos opcionales del formulario llegan como "")
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional())

const isoDate = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Fecha inválida')
    .optional()
)

const baseShape = {
  name: z.string().trim().min(3, 'Escribe al menos 3 caracteres').max(120, 'Máximo 120 caracteres'),
  location: optionalText(160),
  startDate: isoDate,
  endDate: isoDate,
  phase: z.preprocess((v) => (v === '' ? undefined : v), z.enum(PHASES).optional()),
  contingencyBudget: z.coerce
    .number({ error: 'Escribe un número' })
    .min(0, 'No puede ser negativo')
    .max(999_999_999_999, 'Monto demasiado grande'),
}

const datesInOrder = (d: { startDate?: string; endDate?: string }) => !d.startDate || !d.endDate || d.endDate >= d.startDate
const datesMessage = { path: ['endDate'], message: 'La fecha de fin debe ser igual o posterior al inicio' }

export const obraSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((s) => s.toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{1,8}$/, 'Usa de 1 a 8 letras o números, sin espacios ni guiones')),
    ...baseShape,
  })
  .refine(datesInOrder, datesMessage)

/** Edición: la clave no se cambia (los documentos se asignan por el prefijo Obra{clave}_). */
export const obraUpdateSchema = z.object(baseShape).refine(datesInOrder, datesMessage)

export type ObraInput = z.input<typeof obraSchema>
export type Obra = z.output<typeof obraSchema>
export type ObraUpdate = z.output<typeof obraUpdateSchema>

export const memberIdsSchema = z.array(z.guid()).min(1, 'Elige al menos una persona').max(100)

/** Errores de zod como { campo: mensaje } para mostrarlos bajo cada campo. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    if (!out[key]) out[key] = issue.message
  }
  return out
}
