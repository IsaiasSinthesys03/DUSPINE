// Tipos y funciones puras de permisos (sin acceso a la base, se pueden probar con Vitest).
// Catálogo único de capacidades (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §2).

export const CAPABILITY_CATALOG = [
  { key: 'obras.ver', group: 'Obras', label: 'Ver tablero, obras e incidencias', description: 'Tablero de riesgo, lista y detalle de obras, lista de incidencias y galería de avance.' },
  { key: 'obras.editar', group: 'Obras', label: 'Crear y editar obras', description: 'Alta, edición, desactivación y reactivación de obras.' },
  { key: 'incidencias.registrar', group: 'Incidencias', label: 'Registrar incidencias', description: 'Registrar incidencias en las obras donde es miembro y subir fotos del problema.' },
  { key: 'incidencias.gestionar', group: 'Incidencias', label: 'Gestionar incidencias', description: 'Ver las incidencias de todas las obras, asignarlas y cambiar su estado.' },
  { key: 'incidencias.costos', group: 'Incidencias', label: 'Ver y editar costos', description: 'Costo estimado y real de las incidencias, totales y costos de la obra.' },
  { key: 'incidencias.comentar', group: 'Incidencias', label: 'Comentar incidencias', description: 'Agregar comentarios a las incidencias que puede ver.' },
  { key: 'avance.capturar', group: 'Avance', label: 'Capturar avance semanal', description: 'Registrar el avance real de una semana con fotos; alimenta el semáforo.' },
  { key: 'datos.cargar', group: 'Datos e IA', label: 'Cargar datos', description: 'Cargar programa e incidencias por CSV y subir documentos.' },
  { key: 'datos.eliminar', group: 'Datos e IA', label: 'Reiniciar datos', description: 'Reiniciar los datos de demostración y borrar fotos de avance.' },
  { key: 'documentos.procesar', group: 'Datos e IA', label: 'Procesar documentos', description: 'Extraer texto y generar embeddings con el modelo local.' },
  { key: 'asistente.usar', group: 'Datos e IA', label: 'Usar el asistente', description: 'Preguntar sobre los documentos con citas.' },
  { key: 'metricas.ver', group: 'Datos e IA', label: 'Ver métricas', description: 'Tiempos medidos, bitácora de uso y costo de IA.' },
  { key: 'equipo.gestionar', group: 'Administración', label: 'Gestionar el equipo', description: 'Alta de usuarios, cambio de rol, obras y desactivación.' },
  { key: 'roles.gestionar', group: 'Administración', label: 'Gestionar roles', description: 'Crear, editar y borrar roles y sus capacidades.' },
  { key: 'config.editar', group: 'Administración', label: 'Editar la organización', description: 'Nombre de la organización.' },
] as const

export type Capability = (typeof CAPABILITY_CATALOG)[number]['key']
export const CAPABILITY_KEYS = CAPABILITY_CATALOG.map((c) => c.key) as readonly Capability[]

/** Claves de los roles del sistema; los roles personalizados usan claves libres (^[a-z][a-z0-9_]{2,29}$). */
export type RoleKey = string
export const SYSTEM_ROLE_KEYS = ['gerente', 'residente', 'cabo'] as const

export type UserContext = {
  userId: string
  organizationId: string
  organizationName: string
  fullName: string
  email: string
  role: { key: RoleKey; displayName: string }
  capabilities: string[]
  /** Cuenta creada por el gerente con contraseña temporal: debe cambiarla antes de usar el panel. */
  mustChangePassword: boolean
}

export const PERMISSION_DENIED_MESSAGE = 'No tienes permiso para realizar esta acción.'
export const MUST_CHANGE_PASSWORD_MESSAGE = 'Cambia tu contraseña temporal en "Mi perfil" para continuar.'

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

/** La cuenta tiene contraseña temporal: las acciones se niegan hasta que la cambie. */
export class MustChangePasswordError extends PermissionError {
  constructor() {
    super('cambiar_contrasena')
    this.name = 'MustChangePasswordError'
    this.message = MUST_CHANGE_PASSWORD_MESSAGE
  }
}

export function hasPermission(ctx: Pick<UserContext, 'capabilities'> | null, cap: Capability): boolean {
  return ctx?.capabilities.includes(cap) ?? false
}

// ─── Menú (M1 y M11): se arma desde las capacidades, también para roles personalizados ───

export type NavItem = { title: string; url: string; icon: string; anyOf: Capability[] }

export const NAV_ITEMS: NavItem[] = [
  { title: 'Tablero', url: '/dashboard', icon: 'tablero', anyOf: ['obras.ver'] },
  { title: 'Obras', url: '/dashboard/obras', icon: 'obras', anyOf: ['obras.ver'] },
  { title: 'Incidencias', url: '/dashboard/incidencias', icon: 'incidencias', anyOf: ['obras.ver'] },
  { title: 'Avance', url: '/dashboard/avance', icon: 'avance', anyOf: ['avance.capturar'] },
  { title: 'Carga de datos', url: '/dashboard/carga', icon: 'carga', anyOf: ['datos.cargar'] },
  { title: 'Documentos', url: '/dashboard/documentos', icon: 'documentos', anyOf: ['documentos.procesar'] },
  { title: 'Asistente IA', url: '/dashboard/asistente', icon: 'asistente', anyOf: ['asistente.usar'] },
  { title: 'Métricas', url: '/dashboard/metricas', icon: 'metricas', anyOf: ['metricas.ver'] },
  { title: 'Equipo', url: '/dashboard/equipo', icon: 'equipo', anyOf: ['equipo.gestionar'] },
  { title: 'Configuración', url: '/dashboard/configuracion', icon: 'configuracion', anyOf: ['roles.gestionar', 'config.editar'] },
]

/** Ítems del menú que ve quien tiene estas capacidades (lo usan el menú y la vista previa del rol). */
export function menuFor(capabilities: readonly string[]): NavItem[] {
  return NAV_ITEMS.filter((item) => item.anyOf.some((c) => capabilities.includes(c)))
}

/** Solo capacidades del catálogo, sin repetir y en el orden del catálogo. */
export function normalizeCapabilities(caps: readonly string[]): Capability[] {
  return CAPABILITY_KEYS.filter((k) => caps.includes(k))
}
