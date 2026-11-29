import Link from "next/link"
import { RealtimeRefresh } from "@/lib/realtime/realtime-refresh"
import { notFound } from "next/navigation"
import { Bot, MapPin, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { cn } from "@/lib/utils"
import { getProjectDetail } from "@/features/riesgo/queries"
import { formatDeviation, RiskBadge } from "@/features/riesgo/components/risk-badge"
import { ProgressChart } from "@/features/riesgo/components/progress-chart"
import { IncidentsTable } from "@/features/riesgo/components/incidents-table"
import { projectCostSummary } from "@/features/obras/costs"
import { getProjectTeam } from "@/features/obras/queries"
import { phaseLabel } from "@/features/obras/schemas"
import { CostCards } from "@/features/obras/components/cost-cards"
import { TeamTab } from "@/features/obras/components/team-tab"
import { getProgressGallery } from "@/features/avance/queries"
import { ProgressGallery } from "@/features/avance/components/progress-gallery"

export const dynamic = "force-dynamic"

const TABS = ["resumen", "incidencias", "avance", "equipo"] as const
type Tab = (typeof TABS)[number]

function formatDate(iso: string | null) {
  if (!iso) return "—"
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const detail = await getProjectDetail(id).catch(() => null)
  return { title: detail ? `Obra ${detail.project.code}` : "Obra" }
}

export default async function ObraPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ pestana?: string }>
}) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element

  const { id } = await params
  const detail = await getProjectDetail(id)
  if (!detail) notFound()
  const { project, schedule, risk, threshold, incidents } = detail
  const [team, gallery] = await Promise.all([getProjectTeam(project.id), getProgressGallery(project.id)])
  // Solo se calcula con costos (los trae la función incident_costs si el usuario tiene incidencias.costos)
  const costs = projectCostSummary(
    project.contingencyBudget,
    incidents.map((i) => ({ status: i.status, estimatedCost: i.estimatedCost ?? 0, actualCost: i.actualCost }))
  )
  const requested = (await searchParams).pestana
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "resumen"
  const canEdit = hasPermission(access.ctx, "obras.editar")
  // Los costos solo los ve quien gestiona incidencias (M8 RF-M8-12)
  const canSeeCosts = hasPermission(access.ctx, "incidencias.costos")

  return (
    <div className="flex flex-col gap-4">
      <RealtimeRefresh subs={[{ table: "incidents", filter: `project_id=eq.${project.id}` }, { table: "progress_captures", event: "INSERT", filter: `project_id=eq.${project.id}` }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">
              {project.code} · {project.name}
            </h1>
            <RiskBadge status={risk.status} />
            {!project.isActive && (
              <span className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground" data-testid="inactive-badge">
                Inactiva
              </span>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            {project.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {project.location}
              </span>
            )}
            <span>
              {formatDate(project.startDate)} a {formatDate(project.endDate)}
            </span>
            <span>Fase: {phaseLabel(project.phase)}</span>
            {risk.cutoffWeek !== null && (
              <span>
                Semana {risk.cutoffWeek}: {risk.planned}% planeado · {risk.actual}% real · desviación{" "}
                {formatDeviation(risk.deviation)}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button asChild variant="outline" className="h-11">
              <Link href={`/dashboard/obras/${project.id}/editar`}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                Editar obra
              </Link>
            </Button>
          )}
          {hasPermission(access.ctx, "asistente.usar") && project.isActive && (
            <Button asChild variant="outline" className="h-11">
              <Link href={`/dashboard/asistente?obra=${project.id}`}>
                <Bot className="mr-2 h-4 w-4" aria-hidden="true" />
                Preguntar al asistente sobre esta obra
              </Link>
            </Button>
          )}
        </div>
      </div>

      {canSeeCosts && <CostCards costs={costs} />}

      <Tabs defaultValue={tab} className="gap-4">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="resumen">Resumen</TabsTrigger>
          <TabsTrigger value="incidencias">Incidencias ({incidents.length})</TabsTrigger>
          <TabsTrigger value="avance">Avance</TabsTrigger>
          <TabsTrigger value="equipo">Equipo ({team.members.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="resumen" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Avance planeado contra real</CardTitle>
              {risk.weeksOverThreshold > 0 && (
                <p className="text-sm text-muted-foreground">
                  La franja roja marca las semanas con desviación mayor a {threshold} puntos
                  {` (${risk.weeksOverThreshold} semanas seguidas hasta el corte)`}.
                </p>
              )}
            </CardHeader>
            <CardContent>
              {schedule.length ? (
                <ProgressChart points={schedule} threshold={threshold} atRisk={risk.status === "riesgo"} />
              ) : (
                <p className="text-sm text-muted-foreground">Sin programa de obra cargado.</p>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Programa de obra</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-auto rounded-md border">
                  <Table data-testid="schedule-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Semana</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead className="text-right">Planeado</TableHead>
                        <TableHead className="text-right">Real</TableHead>
                        <TableHead className="text-right">Desviación</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {schedule.map((s) => {
                        const over = s.deviation !== null && s.deviation > threshold
                        return (
                          <TableRow key={s.week}>
                            <TableCell>{s.week}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDate(s.weekStart)}</TableCell>
                            <TableCell className="text-right tabular-nums">{s.planned}%</TableCell>
                            <TableCell className="text-right tabular-nums">{s.actual === null ? "—" : `${s.actual}%`}</TableCell>
                            <TableCell
                              className={cn("text-right tabular-nums", over && "font-semibold text-red-700 dark:text-red-300")}
                            >
                              {formatDeviation(s.deviation)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Incidencias</CardTitle>
              </CardHeader>
              <CardContent>
                <IncidentsTable incidents={incidents} showCosts={canSeeCosts} />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="incidencias">
          <Card>
            <CardContent className="pt-6">
              <IncidentsTable incidents={incidents} showCosts={canSeeCosts} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="avance">
          <Card>
            <CardContent className="pt-6">
              <ProgressGallery groups={gallery} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="equipo">
          <Card>
            <CardContent className="pt-6">
              <TeamTab
                projectId={project.id}
                code={project.code}
                members={team.members}
                assignable={team.assignable}
                canManage={hasPermission(access.ctx, "equipo.gestionar")}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
