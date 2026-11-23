// Estados y transiciones de incidencias (docs/modulos/M8_INCIDENCIAS.md §3.2). Función pura.
// La misma tabla está en la base: incident_transition_allowed() y guard_incident_update().

export const INCIDENT_STATUSES = ['OPEN', 'IN_REVIEW', 'CLOSED', 'REJECTED'] as const
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number]

/** Cuentan como abiertas en el tablero de riesgo. */
export const OPEN_STATUSES: readonly IncidentStatus[] = ['OPEN', 'IN_REVIEW']

export type TransitionAction = 'enviar_revision' | 'cerrar' | 'devolver' | 'rechazar' | 'reabrir'

export type Transition = {
  to: IncidentStatus
  action: TransitionAction
  label: string
  needsReason: boolean
  needsSolutionPhoto: boolean
  allowsActualCost: boolean
  /** Si la acción está permitida pero falta un requisito (p. ej. la foto de solución). */
  disabledReason?: string
}

const T: Record<TransitionAction, Omit<Transition, 'disabledReason'>> = {
  enviar_revision: { to: 'IN_REVIEW', action: 'enviar_revision', label: 'Enviar a revisión', needsReason: false, needsSolutionPhoto: true, allowsActualCost: false },
  cerrar: { to: 'CLOSED', action: 'cerrar', label: 'Cerrar', needsReason: false, needsSolutionPhoto: false, allowsActualCost: true },
  devolver: { to: 'OPEN', action: 'devolver', label: 'Devolver a abierta', needsReason: true, needsSolutionPhoto: false, allowsActualCost: false },
  rechazar: { to: 'REJECTED', action: 'rechazar', label: 'Rechazar', needsReason: true, needsSolutionPhoto: false, allowsActualCost: false },
  reabrir: { to: 'OPEN', action: 'reabrir', label: 'Reabrir', needsReason: true, needsSolutionPhoto: false, allowsActualCost: false },
}

const FROM: Record<IncidentStatus, TransitionAction[]> = {
  OPEN: ['enviar_revision', 'rechazar'],
  IN_REVIEW: ['cerrar', 'devolver', 'rechazar'],
  CLOSED: ['reabrir'],
  REJECTED: ['reabrir'],
}

export const NEEDS_SOLUTION_PHOTO = 'Requiere al menos una foto de la solución'

export function isStatus(s: string): s is IncidentStatus {
  return (INCIDENT_STATUSES as readonly string[]).includes(s)
}

/**
 * Transiciones que puede ver el usuario. Quien gestiona hace todas; el asignado solo puede
 * enviar a revisión. "Enviar a revisión" aparece deshabilitada si falta la foto de solución.
 */
export function allowedTransitions(
  from: IncidentStatus,
  who: { canManage: boolean; isAssignee: boolean; hasSolutionPhoto: boolean }
): Transition[] {
  return FROM[from]
    .filter((a) => who.canManage || (a === 'enviar_revision' && who.isAssignee))
    .map((a) => (T[a].needsSolutionPhoto && !who.hasSolutionPhoto ? { ...T[a], disabledReason: NEEDS_SOLUTION_PHOTO } : { ...T[a] }))
}

/** Transición de `from` a `to`, o null si no existe en la tabla. */
export function findTransition(from: IncidentStatus, to: IncidentStatus): Omit<Transition, 'disabledReason'> | null {
  const a = FROM[from].find((x) => T[x].to === to)
  return a ? T[a] : null
}
