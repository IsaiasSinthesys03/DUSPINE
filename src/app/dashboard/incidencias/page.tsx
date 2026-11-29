import Link from "next/link"
import { RealtimeRefresh } from "@/lib/realtime/realtime-refresh"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS, INCIDENT_TYPE_LABELS } from "@/lib/enum-labels"
import { filtersToQuery, PAGE_SIZE, parseIncidentFilters } from "@/features/incidencias/filters"
import { listIncidents, registrableProjects } from "@/features/incidencias/queries"
import { CATEGORIES, PRIORITIES } from "@/features/incidencias/schemas"
import { INCIDENT_STATUSES } from "@/features/incidencias/transitions"
import { IncidentsList } from "@/features/incidencias/components/incidents-list"

export const metadata = { title: "Incidencias" }
export const dynamic = "force-dynamic"

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 })
const selectClass = "h-11 rounded-md border bg-background px-3 text-sm"

export default async function IncidenciasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element
  const { ctx } = access

  const f = parseIncidentFilters(await searchParams)
  const canRegister = hasPermission(ctx, "incidencias.registrar")
  const [{ rows, total, totals, mias }, projects] = await Promise.all([
    listIncidents(f),
    canRegister ? registrableProjects() : Promise.resolve([]),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="flex flex-col gap-4 pb-20 sm:pb-0">
      <RealtimeRefresh subs={[{ table: "incidents" }]} />
      <PageHeader
        title="Incidencias"
        subtitle={`${total} ${total === 1 ? "incidencia" : "incidencias"}`}
        actions={
          canRegister && (
            <Button asChild className="hidden h-11 sm:inline-flex">
              <Link href="/dashboard/incidencias/nueva">
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Registrar incidencia
              </Link>
            </Button>
          )
        }
      />

      {totals && (
        <p className="text-sm text-muted-foreground" data-testid="incident-totals">
          Costo estimado abierto: <strong className="text-foreground">{money.format(totals.openEstimated)}</strong> · Costo real
          (cerradas): <strong className="text-foreground">{money.format(totals.closedActual)}</strong>
        </p>
      )}

      <form className="flex flex-wrap items-end gap-2" role="search" data-testid="incident-filters">
        <div className="grid min-w-0 flex-1 basis-48 gap-1">
          <label htmlFor="q" className="text-xs text-muted-foreground">
            Buscar
          </label>
          <Input id="q" name="q" defaultValue={f.q} placeholder="Título" className="h-11" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="obra" className="text-xs text-muted-foreground">
            Obra
          </label>
          <select id="obra" name="obra" defaultValue={f.obra} className={selectClass}>
            <option value="">Todas</option>
            {projects.map((p) => (
              <option key={p.id} value={p.code}>
                {p.code}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="estado" className="text-xs text-muted-foreground">
            Estado
          </label>
          <select id="estado" name="estado" defaultValue={f.estado} className={selectClass}>
            <option value="abiertas">Abiertas y en revisión</option>
            <option value="todas">Todas</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {INCIDENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="prioridad" className="text-xs text-muted-foreground">
            Prioridad
          </label>
          <select id="prioridad" name="prioridad" defaultValue={f.prioridad} className={selectClass}>
            <option value="">Todas</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {INCIDENT_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="categoria" className="text-xs text-muted-foreground">
            Categoría
          </label>
          <select id="categoria" name="categoria" defaultValue={f.categoria} className={selectClass}>
            <option value="">Todas</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {INCIDENT_TYPE_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="asignado" className="text-xs text-muted-foreground">
            Asignado
          </label>
          <select id="asignado" name="asignado" defaultValue={f.asignado} className={selectClass}>
            <option value="">Todos</option>
            <option value="yo">A mí</option>
            <option value="nadie">Sin asignar</option>
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="mias" className="text-xs text-muted-foreground">
            Mostrar
          </label>
          <select id="mias" name="mias" defaultValue={mias ? "1" : "0"} className={selectClass}>
            <option value="0">Todas las que veo</option>
            <option value="1">Solo mías</option>
          </select>
        </div>
        <Button type="submit" variant="secondary" className="h-11">
          Filtrar
        </Button>
      </form>

      <IncidentsList rows={rows} showCosts={totals !== null} />

      {pages > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Páginas">
          {f.page > 1 ? (
            <Link className="underline" href={`/dashboard/incidencias${filtersToQuery({ ...f, mias }, { pagina: String(f.page - 1) })}`}>
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Página {f.page} de {pages}
          </span>
          {f.page < pages ? (
            <Link className="underline" href={`/dashboard/incidencias${filtersToQuery({ ...f, mias }, { pagina: String(f.page + 1) })}`}>
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      {canRegister && (
        // Botón flotante en celular
        <Button asChild className="fixed bottom-4 right-4 z-10 h-12 rounded-full px-5 shadow-lg sm:hidden">
          <Link href="/dashboard/incidencias/nueva" aria-label="Registrar incidencia">
            <Plus className="mr-1 h-5 w-5" aria-hidden="true" />
            Registrar
          </Link>
        </Button>
      )}
    </div>
  )
}
