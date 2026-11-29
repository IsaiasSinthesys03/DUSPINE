'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserContext } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'
import { NOTIFICATION_RETENTION_DAYS, type NotificationRow } from './format'

// Notificaciones del usuario (docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md §4). La RLS solo deja
// ver, marcar y borrar las propias; las crean los triggers de la base.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
const isGuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)

function toRow(n: { id: string; type: string; title: string; body: string | null; incident_id: string | null; project_id: string | null; read_at: string | null; created_at: string }): NotificationRow {
  return { id: n.id, type: n.type, title: n.title, body: n.body, incidentId: n.incident_id, projectId: n.project_id, readAt: n.read_at, createdAt: n.created_at }
}

export async function listNotifications(limit = 50): Promise<{ rows: NotificationRow[]; unread: number }> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return { rows: [], unread: 0 }
  const supabase = await createClient()
  const [rows, unread] = await Promise.all([
    supabase.from('notifications').select('id, type, title, body, incident_id, project_id, read_at, created_at').eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(Math.min(Math.max(limit, 1), 50)),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId).is('read_at', null),
  ])
  if (rows.error) throw new Error(dbErrorMessage(rows.error, 'No se pudieron leer las notificaciones'))
  return { rows: rows.data.map(toRow), unread: unread.count ?? 0 }
}

export async function markRead(id: string): Promise<Result> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return { ok: false, error: 'Tu sesión terminó' }
  if (!isGuid(id)) return { ok: false, error: 'Notificación no válida' }
  const supabase = await createClient()
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('user_id', ctx.userId).is('read_at', null)
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo marcar como leída') }
  revalidatePath('/dashboard/notificaciones')
  return { ok: true }
}

export async function markAllRead(): Promise<Result<{ updated: number }>> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return { ok: false, error: 'Tu sesión terminó' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', ctx.userId).is('read_at', null).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudieron marcar como leídas') }
  revalidatePath('/dashboard/notificaciones')
  return { ok: true, updated: data.length }
}

/** Limpieza de las de más de 90 días del propio usuario (se llama al abrir la página; sin cron). */
export async function purgeOldNotifications(): Promise<number> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return 0
  const supabase = await createClient()
  const before = new Date(Date.now() - NOTIFICATION_RETENTION_DAYS * 86_400_000).toISOString()
  const { data } = await supabase.from('notifications').delete().eq('user_id', ctx.userId).lt('created_at', before).select('id')
  return data?.length ?? 0
}
