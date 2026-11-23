import Link from "next/link"
import { OctagonAlert } from "lucide-react"
import { IncidentStatusBadge } from "./badges"
import { formatDate } from "./incidents-list"
import type { IncidentRow } from "../queries"

/** Bloque del tablero: incidencias críticas abiertas más recientes (M8 §4.4). Se oculta si no hay. */
export function CriticalIncidents({ rows }: { rows: IncidentRow[] }) {
  if (rows.length === 0) return null
  return (
    <section className="rounded-lg border border-red-200 bg-red-50/50 p-4 dark:border-red-900 dark:bg-red-950/30" data-testid="critical-incidents">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-200">
        <OctagonAlert className="h-4 w-4" aria-hidden="true" />
        Incidencias críticas abiertas
      </h2>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <Link href={`/dashboard/incidencias/${r.id}`} className="font-medium hover:underline">
              {r.label} · {r.title}
            </Link>
            <span className="flex items-center gap-2 text-muted-foreground">
              {formatDate(r.occurredOn)}
              <IncidentStatusBadge status={r.status} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
