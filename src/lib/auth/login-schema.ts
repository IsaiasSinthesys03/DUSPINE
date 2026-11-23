import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().trim().email('Escribe un correo válido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
})

export type LoginInput = z.infer<typeof loginSchema>

/** Solo se permite volver a rutas internas del panel (evita redirecciones abiertas). */
export function safeRedirect(target: unknown): string {
  if (typeof target === 'string' && /^\/dashboard(\/|\?|$)/.test(target) && !target.startsWith('//')) {
    return target
  }
  return '/dashboard'
}
