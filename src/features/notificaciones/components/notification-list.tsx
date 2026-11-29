"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { markAllRead, markRead } from "../actions"
import { notificationText, relativeTime, type NotificationRow } from "../format"

export function NotificationList({ rows }: { rows: NotificationRow[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const unread = rows.filter((r) => !r.readAt).length
  return (
    <div className="grid gap-2">
      <div className="flex justify-end">
        <Button
          variant="outline"
          disabled={pending || unread === 0}
          onClick={() =>
            start(async () => {
              await markAllRead()
              router.refresh()
            })
          }
        >
          Marcar todas como leídas
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Sin notificaciones.</p>
      ) : (
        <ul className="divide-y rounded-md border" data-testid="notifications-page">
          {rows.map((n) => {
            const t = notificationText(n)
            return (
              <li key={n.id}>
                <button
                  type="button"
                  className="flex w-full gap-3 px-4 py-3 text-left hover:bg-muted"
                  data-read={n.readAt ? "1" : "0"}
                  onClick={() =>
                    start(async () => {
                      if (!n.readAt) await markRead(n.id)
                      router.push(t.href)
                    })
                  }
                >
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-sky-500")} aria-hidden="true" />
                  <span className="min-w-0 text-sm">
                    <span className={cn("block", !n.readAt && "font-medium")}>{t.title}</span>
                    {t.body && <span className="block text-muted-foreground">{t.body}</span>}
                    <span className="block text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
