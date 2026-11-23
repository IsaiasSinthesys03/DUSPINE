import Link from "next/link"
import { notFound } from "next/navigation"
import { Bot, MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { cn } from "@/lib/utils"
import { getProjectDetail } from "@/features/riesgo/queries"
import { formatDeviation, RiskBadge } from "@/features/riesgo/components/risk-badge"
import { ProgressChart } from "@/features/riesgo/components/progress-chart"
import { IncidentsTable } from "@/features/riesgo/components/incidents-table"

export const dynamic = "force-dynamic"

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

export default async function ObraPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element

  const { id } = await params
  const detail = await getProjectDetail(id)
  if (!detail) notFound()
  const { project, schedule, risk, threshold, incidents } = detail

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">
              {project.code} · {project.name}
            </h1>
            <RiskBadge status={risk.status} />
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
            {risk.cutoffWeek !== null && (
              <span>
                Semana {risk.cutoffWeek}: {risk.planned}% planeado · {risk.actual}% real · desviación{" "}
                {formatDeviation(risk.deviation)}
              </span>
            )}
          </p>
        </div>
        {hasPermission(access.ctx, "asistente.usar") && (
          <Button asChild variant="outline">
            <Link href={`/dashboard/asistente?obra=${project.id}`}>
              <Bot className="mr-2 h-4 w-4" aria-hidden="true" />
              Preguntar al asistente sobre esta obra
            </Link>
          </Button>
        )}
      </div>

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
            <IncidentsTable incidents={incidents} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
