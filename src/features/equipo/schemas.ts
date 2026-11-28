// Validación de equipo, roles y configuración (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §4). Puras.
import { z } from 'zod'
import { CAPABILITY_KEYS } from '@/lib/auth/capabilities'
import { passwordProblems } from './password'

const name = z.string().trim().min(3, 'Escribe al menos 3 caracteres').max(120, 'Máximo 120 caracteres')

export const newUserSchema = z.object({
  fullName: name,
  email: z.string().trim().toLowerCase().pipe(z.email({ error: 'Correo no válido' })),
  roleId: z.guid({ error: 'Elige el rol' }),
  projectIds: z.array(z.guid()).max(50).default([]),
})

export const roleSchema = z.object({
  displayName: z.string().trim().min(3, 'Escribe al menos 3 caracteres').max(60, 'Máximo 60 caracteres'),
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{2,29}$/, 'Usa de 3 a 30 letras minúsculas, números o guion bajo, empezando con letra'),
  capabilities: z
    .array(z.string())
    .transform((caps): string[] => CAPABILITY_KEYS.filter((k) => caps.includes(k)))
    .refine((caps) => caps.length > 0, 'Elige al menos un permiso'),
})
export const roleUpdateSchema = roleSchema.omit({ key: true })

export const orgSchema = z.object({ name })

export const profileSchema = z.object({
  fullName: name,
  phone: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().regex(/^[0-9+ ()-]{7,20}$/, 'Teléfono no válido').optional()
  ),
})

export const passwordChangeSchema = z
  .object({
    current: z.string().min(1, 'Escribe tu contraseña actual'),
    next: z.string().superRefine((pw, ctx) => {
      const p = passwordProblems(pw)
      if (p.length) ctx.addIssue({ code: 'custom', message: `La contraseña nueva necesita ${p.join(', ')}` })
    }),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { path: ['confirm'], message: 'Las contraseñas no coinciden' })
  .refine((d) => d.next !== d.current, { path: ['next'], message: 'La contraseña nueva debe ser distinta de la actual' })

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of error.issues) out[String(i.path[0] ?? 'form')] ??= i.message
  return out
}
