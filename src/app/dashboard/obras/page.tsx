import Link from "next/link"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { listProjectsOverview, parseProjectFilters } from "@/features/obras/queries"
import { PHASE_LABELS, PHASES } from "@/features/obras/schemas"
import { ProjectsTable } from "@/features/obras/components/projects-table"

export const metadata = { title: "Obras" }
export const dynamic = "force-dynamic"

export default async function ObrasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element

  const filters = parseProjectFilters(await searchParams)
  const rows = await listProjectsOverview(filters)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Obras"
        subtitle={`${rows.length} ${rows.length === 1 ? "obra" : "obras"}`}
        actions={
          hasPermission(access.ctx, "obras.editar") && (
            <Button asChild className="h-11">
              <Link href="/dashboard/obras/nueva">
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Nueva obra
              </Link>
            </Button>
          )
        }
      />

      {/* Filtros por GET: funcionan sin JavaScript y quedan en la URL */}
      <form className="flex flex-wrap items-end gap-2" role="search" data-testid="project-filters">
        <div className="grid min-w-0 flex-1 basis-48 gap-1">
          <label htmlFor="q" className="text-xs text-muted-foreground">
            Buscar
          </label>
          <Input id="q" name="q" defaultValue={filters.q} placeholder="Clave o nombre" className="h-11" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="estado" className="text-xs text-muted-foreground">
            Estado
          </label>
          <select id="estado" name="estado" defaultValue={filters.estado} className="h-11 rounded-md border bg-background px-3 text-sm">
            <option value="activas">Activas</option>
            <option value="inactivas">Inactivas</option>
            <option value="todas">Todas</option>
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="fase" className="text-xs text-muted-foreground">
            Fase
          </label>
          <select id="fase" name="fase" defaultValue={filters.fase} className="h-11 rounded-md border bg-background px-3 text-sm">
            <option value="">Todas</option>
            {PHASES.map((p) => (
              <option key={p} value={p}>
                {PHASE_LABELS[p]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="secondary" className="h-11">
          Filtrar
        </Button>
      </form>

      <ProjectsTable rows={rows} />
    </div>
  )
}
