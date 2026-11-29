import { PageHeader } from "@/components/ui/page-header"
import { NoConnection } from "@/components/layout/no-connection"
import { DbConnectionError, getCurrentUserContext } from "@/lib/auth/permissions"
import { RealtimeRefresh } from "@/lib/realtime/realtime-refresh"
import { listNotifications, purgeOldNotifications } from "@/features/notificaciones/actions"
import { NotificationList } from "@/features/notificaciones/components/notification-list"

export const metadata = { title: "Notificaciones" }
export const dynamic = "force-dynamic"

// Notificaciones del usuario (M12). Cualquiera con sesión; solo ve las suyas (RLS).
export default async function NotificacionesPage() {
  let ctx
  try {
    ctx = await getCurrentUserContext()
  } catch (err) {
    if (err instanceof DbConnectionError) return <NoConnection />
    throw err
  }
  if (!ctx) return null
  await purgeOldNotifications() // las de más de 90 días, sin cron
  const { rows, unread } = await listNotifications(50)

  return (
    <div className="flex flex-col gap-4">
      <RealtimeRefresh subs={[{ table: "notifications", filter: `user_id=eq.${ctx.userId}` }]} debounceMs={300} />
      <PageHeader title="Notificaciones" subtitle={`${unread} sin leer · se conservan 90 días`} />
      <NotificationList rows={rows} />
    </div>
  )
}
