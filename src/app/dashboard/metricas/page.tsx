import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/ui/page-header"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePagePermission } from "@/lib/auth/permissions"
import { cn } from "@/lib/utils"
import { NETWORK_NOTE, parseRange, taskLabel, TARGET_MS, type Range } from "@/features/metricas/aggregate"
import { getMetrics } from "@/features/metricas/queries"
import { LatencyChart } from "@/features/metricas/components/latency-chart"
import { ExportCsvButton } from "@/features/metricas/components/export-csv-button"

export const metadata = { title: "Métricas" }
export const dynamic = "force-dynamic"

const RANGES: { value: Range; label: string }[] = [
  { value: "hoy", label: "Hoy" },
  { value: "7d", label: "Últimos 7 días" },
  { value: "todo", label: "Todo" },
]

const ms = (n: number | null) =>
  n === null ? "—" : `${n.toLocaleString("es-MX", { minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: n < 100 ? 2 : 0 })} ms`

const dateFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "medium" })

export default async function MetricasPage({ searchParams }: { searchParams: Promise<{ rango?: string }> }) {
  const access = await requirePagePermission("metricas.ver")
  if (!access.ok) return access.element

  const range = parseRange((await searchParams).rango)
  const m = await getMetrics(range)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Métricas del prototipo" subtitle="Tiempos medidos en el servidor y bitácora de uso" />
        <Card className="min-w-64" data-testid="cost-card">
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Costo de IA acumulado</p>
            <p className="text-2xl font-semibold">$0.00 MXN</p>
            <p className="text-xs text-muted-foreground">Modelos locales con Ollama · sin APIs de pago</p>
          </CardContent>
        </Card>
      </div>

      {m.nonLocal.length > 0 && (
        <p role="alert" data-testid="non-local-alert" className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Se detectó un modelo no local: {m.nonLocal.join(", ")}
        </p>
      )}

      <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Rango">
        <span className="text-muted-foreground">Rango:</span>
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={`/dashboard/metricas?rango=${r.value}`}
            aria-current={range === r.value ? "page" : undefined}
            className={cn(
              "rounded-md border px-3 py-1",
              range === r.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
            )}
          >
            {r.label}
          </Link>
        ))}
        <span className="text-muted-foreground">· {m.total} registros</span>
      </nav>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tiempos por operación</CardTitle>
        </CardHeader>
        <CardContent>
          <Table data-testid="metrics-table">
            <TableHeader>
              <TableRow>
                <TableHead>Operación</TableHead>
                <TableHead className="text-right">Ejecuciones</TableHead>
                <TableHead className="text-right">Promedio</TableHead>
                <TableHead className="text-right">Máximo</TableHead>
                <TableHead className="text-right">Último</TableHead>
                <TableHead>Meta</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.stats.map((s) => (
                <TableRow key={s.taskType} data-testid={`metric-${s.taskType}`}>
                  <TableCell className="font-medium">
                    {s.label}
                    {s.taskType === "network_roundtrip" && (
                      <p className="text-xs font-normal text-muted-foreground" data-testid="network-note">
                        {NETWORK_NOTE}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s.count}</TableCell>
                  <TableCell className="text-right tabular-nums">{ms(s.avgMs)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ms(s.maxMs)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ms(s.lastMs)}</TableCell>
                  <TableCell>
                    {s.hasTarget && s.withinTarget !== null ? (
                      <span
                        data-testid="target-badge"
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-xs",
                          s.withinTarget
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                            : "border-red-300 bg-red-50 text-red-800"
                        )}
                      >
                        {s.withinTarget ? `< ${TARGET_MS} ms ✔` : `≥ ${TARGET_MS} ms ✘`}
                      </span>
                    ) : s.hasTarget ? (
                      `< ${TARGET_MS} ms`
                    ) : s.taskType === "network_roundtrip" ? (
                      "— (sin meta)"
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimas 20 ejecuciones de la regla y la búsqueda</CardTitle>
        </CardHeader>
        <CardContent>
          {m.chart.length > 0 ? (
            <LatencyChart points={m.chart} />
          ) : (
            <p className="text-sm text-muted-foreground">Sin ejecuciones en este rango.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Últimos registros ({m.recent.length})</CardTitle>
          <ExportCsvButton rows={m.recent} range={range} />
        </CardHeader>
        <CardContent>
          <Table data-testid="logs-table">
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Operación</TableHead>
                <TableHead>Modelo</TableHead>
                <TableHead className="text-right">ms</TableHead>
                <TableHead>Éxito</TableHead>
                <TableHead>Respaldo</TableHead>
                <TableHead>Usuario</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.recent.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{dateFmt.format(new Date(r.createdAt))}</TableCell>
                  <TableCell>{taskLabel(r.taskType)}</TableCell>
                  <TableCell className="break-all">{r.model}</TableCell>
                  <TableCell className="text-right tabular-nums">{ms(r.latencyMs)}</TableCell>
                  <TableCell>{r.success ? "sí" : "no"}</TableCell>
                  <TableCell>{r.usedFallback ? "sí" : "no"}</TableCell>
                  <TableCell>{r.user}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
