// Texto de las notificaciones en el panel (docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md §3). Pura.
// El trigger guarda el estado como código ("Incidencia B-15: CLOSED"); aquí se muestra en español.
import { INCIDENT_STATUS_LABELS } from '@/lib/enum-labels'

export type NotificationRow = {
  id: string
  type: 'asignada' | 'estado' | 'comentario' | string
  title: string
  body: string | null
  incidentId: string | null
  projectId: string | null
  readAt: string | null
  createdAt: string
}

export function notificationText(n: NotificationRow): { title: string; body: string; href: string } {
  let title = n.title
  if (n.type === 'estado') {
    title = title.replace(/: ([A-Z_]+)$/, (_, code: string) => `: ${INCIDENT_STATUS_LABELS[code] ?? code}`)
  }
  const href = n.incidentId ? `/dashboard/incidencias/${n.incidentId}` : n.projectId ? `/dashboard/obras/${n.projectId}` : '/dashboard/notificaciones'
  return { title, body: n.body ?? '', href }
}

/** "hace 2 min", "hace 1 h", "hace 3 d" (sin segundos). */
export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 60) return 'hace un momento'
  const m = Math.round(s / 60)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} d`
}

export const NOTIFICATION_RETENTION_DAYS = 90
