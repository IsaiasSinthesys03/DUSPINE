// Validación de la captura de avance semanal (docs/modulos/M10_AVANCE_SEMANAL.md §5). Pura.
import { z } from 'zod'

export const photoMetaSchema = z.object({
  path: z.string().min(10).max(300),
  size: z.number().int().positive().max(5 * 1024 * 1024),
  width: z.number().int().positive().max(4000),
  height: z.number().int().positive().max(4000),
  caption: z.string().trim().max(120).optional(),
})

export const progressCaptureSchema = z.object({
  captureId: z.guid(),
  projectId: z.guid({ error: 'Elige la obra' }),
  week: z.coerce.number({ error: 'Elige la semana' }).int().min(1, 'Elige la semana').max(52),
  actualProgress: z.coerce
    .number({ error: 'Escribe el avance real' })
    .min(0, 'El avance va de 0 a 100')
    .max(100, 'El avance va de 0 a 100')
    .refine((n) => Math.round(n * 100) === n * 100, 'Máximo 2 decimales'),
  note: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(500, 'Máximo 500 caracteres').optional()),
  photos: z.array(photoMetaSchema).min(1, 'Agrega al menos 1 foto de avance').max(5, 'Máximo 5 fotos'),
})

export type ProgressCaptureInput = z.input<typeof progressCaptureSchema>

/** ¿La ruta corresponde a esta captura? (el servidor no confía en la ruta que envía el cliente) */
export function isProgressPhotoPath(path: string, org: string, project: string, week: number, capture: string): boolean {
  return new RegExp(`^${org}/${project}/avance/${week}/${capture}/[0-9a-f-]{36}\\.jpg$`, 'i').test(path)
}
