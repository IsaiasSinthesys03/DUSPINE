// Tipos y funciones puras de permisos (sin acceso a la base, se pueden probar con Vitest)

export type Capability =
  | 'obras.ver'
  | 'datos.cargar'
  | 'datos.eliminar'
  | 'documentos.procesar'
  | 'asistente.usar'
  | 'metricas.ver'
  // Operación (docs/04b_BASE_DE_DATOS_OPERACION.md §5)
  | 'obras.editar'
  | 'incidencias.registrar'
  | 'incidencias.gestionar'
  | 'incidencias.comentar'
  | 'avance.capturar'
  | 'equipo.gestionar'
  | 'roles.gestionar'
  | 'config.editar'

export type RoleKey = 'gerente' | 'residente' | 'cabo'

export type UserContext = {
  userId: string
  organizationId: string
  organizationName: string
  fullName: string
  email: string
  role: { key: RoleKey; displayName: string }
  capabilities: string[]
}

export const PERMISSION_DENIED_MESSAGE = 'No tienes permiso para realizar esta acción.'

/** Error que lanza requirePermission; la Server Action lo convierte en { ok: false, error }. */
export class PermissionError extends Error {
  readonly capability: string
  constructor(capability: string) {
    super(PERMISSION_DENIED_MESSAGE)
    this.name = 'PermissionError'
    this.capability = capability
  }
}

/**
 * No se pudo hablar con Supabase al leer la sesión (corte de red). Extiende PermissionError para que
 * todas las acciones que ya atrapan PermissionError devuelvan este mensaje en lugar de lanzar; las
 * páginas lo distinguen y muestran <NoConnection /> en vez de "No tienes permiso".
 */
export class DbConnectionError extends PermissionError {
  constructor() {
    super('conexion')
    this.name = 'DbConnectionError'
    this.message = 'Sin conexión con la base de datos, reintenta.'
  }
}

export function hasPermission(ctx: Pick<UserContext, 'capabilities'> | null, cap: Capability): boolean {
  return ctx?.capabilities.includes(cap) ?? false
}
