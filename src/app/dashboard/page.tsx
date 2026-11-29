import Link from "next/link"
import { RealtimeRefresh } from "@/lib/realtime/realtime-refresh"
import { AlertTriangle, Building2, LayoutDashboard, OctagonAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { KPICard } from "@/components/ui/kpi-card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { cn } from "@/lib/utils"
import { getProjectRiskBoard } from "@/features/riesgo/queries"
import { NoConnection } from "@/components/layout/no-connection"
import { isNetworkError, NO_DB_CONNECTION } from "@/lib/network-errors"
import { listCriticalOpen } from "@/features/incidencias/queries"
import { CriticalIncidents } from "@/features/incidencias/components/critical-incidents"
import { formatDeviation, RiskBadge } from "@/features/riesgo/components/risk-badge"
import { TimingBadge } from "@/features/riesgo/components/timing-badge"

export const metadata = {
  title: "Tablero",
}

// Siempre se calcula en cada visita: la medición del Hito 2 es por recarga
export const dynamic = "force-dynamic"

const pct = (n: number | null) => (n === null ? "—" : `${Number.isInteger(n) ? n : n.toFixed(1)}%`)

export default async function DashboardPage() {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element
  const { ctx } = access

  let data: [Awaited<ReturnType<typeof getProjectRiskBoard>>, Awaited<ReturnType<typeof listCriticalOpen>>]
  try {
    data = await Promise.all([getProjectRiskBoard(), listCriticalOpen(5)])
  } catch (err) {
    // Corte de red con Supabase: mensaje claro en lugar del error genérico
    if (err instanceof Error && (err.message === NO_DB_CONNECTION || isNetworkError(err))) return <NoConnection />
    throw err
  }
  const [board, critical] = data
  const hasSchedule = board.rows.some((r) => r.status !== "sin_programa")

  if (!hasSchedule) {
    return (
      <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-4">
        <EmptyState
          icon={LayoutDashboard}
          title="Tablero de obras"
          description="Carga el programa de obra para ver el estado de las obras"
        />
        {hasPermission(ctx, "datos.cargar") && (
          <Button asChild>
            <Link href="/dashboard/carga">Ir a Carga de datos</Link>
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <RealtimeRefresh subs={[{ table: "incidents" }, { table: "progress_captures", event: "INSERT" }]} />
      <div className="grid gap-4 md:grid-cols-3">
        <KPICard
          title="Obras en riesgo"
          value={`${board.totals.atRisk} de ${board.totals.projects}`}
          icon={Building2}
          variant={board.totals.atRisk > 0 ? "danger" : "success"}
        />
        <KPICard title="Incidencias abiertas" value={board.totals.openIncidents} icon={AlertTriangle} />
        <KPICard
          title="Incidencias críticas abiertas"
          value={board.totals.criticalOpen}
          icon={OctagonAlert}
          variant={board.totals.criticalOpen > 0 ? "danger" : "default"}
        />
      </div>

      <CriticalIncidents rows={critical} />

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Estado de las obras</h1>
          <p className="text-sm text-muted-foreground">
            Umbral: desviación mayor a {board.threshold} puntos = en riesgo
          </p>
        </div>
        <TimingBadge
          label="Regla de riesgo"
          ms={board.timing.ms}
          withinTarget={board.timing.withinTarget}
          title={`Cálculo de la regla para las ${board.totals.projects} obras, medido en el servidor. La consulta a la base se mide aparte en Métricas.`}
        />
      </div>

      <div className="overflow-auto rounded-md border">
        <Table data-testid="risk-board">
          <TableHeader>
            <TableRow>
              <TableHead>Estado</TableHead>
              <TableHead>Obra</TableHead>
              <TableHead className="text-right">Semana de corte</TableHead>
              <TableHead className="text-right">Avance planeado</TableHead>
              <TableHead className="text-right">Avance real</TableHead>
              <TableHead className="text-right">Desviación</TableHead>
              <TableHead className="text-right">Incidencias abiertas</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {board.rows.map((r) => {
              const href = `/dashboard/obras/${r.projectId}`
              const gray = r.status === "sin_programa"
              return (
                <TableRow
                  key={r.projectId}
                  data-testid={`risk-row-${r.code}`}
                  data-status={r.status}
                  className={cn(
                    "relative cursor-pointer",
                    r.status === "riesgo" && "bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-950/60",
                    gray && "text-muted-foreground"
                  )}
                >
                  <TableCell>
                    <RiskBadge status={r.status} />
                  </TableCell>
                  <TableCell>
                    {/* El enlace cubre toda la fila */}
                    <Link href={href} className="font-medium after:absolute after:inset-0">
                      {r.code} · {r.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">{r.cutoffWeek === null ? "—" : `Sem ${r.cutoffWeek}`}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(r.planned)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(r.actual)}</TableCell>
                  <TableCell
                    className={cn("text-right tabular-nums", r.status === "riesgo" && "font-bold text-red-700 dark:text-red-300")}
                    data-testid={`deviation-${r.code}`}
                  >
                    {formatDeviation(r.deviation)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {gray && r.openIncidents === 0 ? "—" : `${r.openIncidents} (${r.criticalOpen} críticas)`}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
