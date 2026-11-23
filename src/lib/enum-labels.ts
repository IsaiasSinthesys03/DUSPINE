/**
 * Etiquetas en español para los valores de enumeraciones.
 * Usar estas funciones en toda la interfaz para mantener la misma traducción.
 */

// ─── Estado de incidencia ───────────────────────────────────────────────────

export const INCIDENT_STATUS_LABELS: Record<string, string> = {
  OPEN: "Abierta",
  IN_REVIEW: "En revisión",
  CLOSED: "Cerrada",
  REJECTED: "Rechazada",
}

export const INCIDENT_SOURCE_LABELS: Record<string, string> = {
  csv: "CSV",
  panel: "Panel",
}

export function getLabelForStatus(status: string): string {
  return INCIDENT_STATUS_LABELS[status] ?? status
}

// ─── Prioridad de incidencia ────────────────────────────────────────────────

export const INCIDENT_PRIORITY_LABELS: Record<string, string> = {
  NORMAL: "Normal",
  CRITICAL: "Crítica",
}

export function getLabelForPriority(priority: string): string {
  return INCIDENT_PRIORITY_LABELS[priority] ?? priority
}

// ─── Tipo de incidencia (docs/05_DATASET_PRUEBA.md) ─────────────────────────

export const INCIDENT_TYPE_LABELS: Record<string, string> = {
  MATERIAL: "Material",
  CLIMA: "Clima",
  SEGURIDAD: "Seguridad",
  CALIDAD: "Calidad",
  PROYECTO: "Proyecto",
  MANO_DE_OBRA: "Mano de obra",
}

export function getLabelForIncidentType(type: string): string {
  return INCIDENT_TYPE_LABELS[type] ?? type
}
