"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useRealtimeRefresh } from "@/lib/realtime/use-realtime-refresh"
import { listNotifications, markAllRead, markRead } from "../actions"
import { notificationText, relativeTime, type NotificationRow } from "../format"

// Campana del encabezado e indicador "En vivo" (M12 §3). La suscripción a notifications filtra por
// user_id y además la RLS solo entrega las del usuario.

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter()
  const [rows, setRows] = useState<NotificationRow[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [, start] = useTransition()

  const load = useCallback(() => {
    void listNotifications(10)
      .then((r) => {
        setRows(r.rows)
        setUnread(r.unread)
      })
      .catch(() => undefined) // sin red: se queda lo último que se tenía
  }, [])

  useEffect(() => load(), [load])
  const { live } = useRealtimeRefresh([{ table: "notifications", filter: `user_id=eq.${userId}` }], { debounceMs: 300, onEvent: load })

  const openOne = (n: NotificationRow) =>
    start(async () => {
      if (!n.readAt) await markRead(n.id)
      setOpen(false)
      load()
      router.push(notificationText(n).href)
    })

  return (
    <div className="flex items-center gap-2">
      <span
        data-testid="live-indicator"
        data-live={live ? "1" : "0"}
        className={cn("hidden items-center gap-1 text-xs sm:inline-flex", live ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}
        title={live ? "Los cambios aparecen sin recargar" : "Sin conexión en vivo: los cambios se ven al recargar"}
      >
        <span className={cn("h-2 w-2 rounded-full", live ? "bg-emerald-500" : "bg-zinc-400")} aria-hidden="true" />
        {live ? "En vivo" : "Sin actualización en vivo"}
      </span>
      <Popover open={open} onOpenChange={(o) => (setOpen(o), o && load())}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label={`Notificaciones: ${unread} sin leer`} data-testid="notification-bell">
            <Bell className="h-5 w-5" aria-hidden="true" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white" data-testid="notification-count">
                {unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-0 sm:w-96">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <p className="text-sm font-semibold">Notificaciones</p>
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              disabled={unread === 0}
              onClick={() =>
                start(async () => {
                  await markAllRead()
                  load()
                })
              }
            >
              Marcar todas como leídas
            </Button>
          </div>
          <ul className="max-h-96 overflow-auto" data-testid="notification-list">
            {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Sin notificaciones.</li>}
            {rows.map((n) => {
              const t = notificationText(n)
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openOne(n)}
                    className="flex w-full gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                    data-testid="notification-item"
                    data-read={n.readAt ? "1" : "0"}
                  >
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-sky-500")} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className={cn("block", !n.readAt && "font-medium")}>{t.title}</span>
                      {t.body && <span className="block truncate text-muted-foreground">{t.body}</span>}
                      <span className="block text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="border-t px-3 py-2 text-right">
            <Link href="/dashboard/notificaciones" className="text-sm underline" onClick={() => setOpen(false)}>
              Ver todas
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
