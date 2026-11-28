import { PageHeader } from "@/components/ui/page-header"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePagePermission } from "@/lib/auth/permissions"
import { RISK_THRESHOLD } from "@/features/riesgo/config"
import { getCaptureContext } from "@/features/avance/queries"
import { CaptureForm } from "@/features/avance/components/capture-form"

export const metadata = { title: "Avance semanal" }
export const dynamic = "force-dynamic"

const dateTime = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" })
const pct = (n: number | null) => (n === null ? "—" : `${n}%`)

export default async function AvancePage() {
  const access = await requirePagePermission("avance.capturar")
  if (!access.ok) return access.element
  const { projects, recent } = await getCaptureContext()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Capturar avance semanal" subtitle="El avance real alimenta el semáforo del tablero" />
      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay obras activas con programa cargado.</p>
      ) : (
        <CaptureForm projects={projects} orgId={access.ctx.organizationId} threshold={RISK_THRESHOLD} />
      )}

      <section className="grid gap-2">
        <h2 className="text-base font-semibold">Últimas capturas</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin capturas.</p>
        ) : (
          <div className="overflow-auto rounded-md border">
            <Table data-testid="recent-captures">
              <TableHeader>
                <TableRow>
                  <TableHead>Obra</TableHead>
                  <TableHead>Semana</TableHead>
                  <TableHead className="text-right">Avance</TableHead>
                  <TableHead className="text-right">Anterior</TableHead>
                  <TableHead>Quién</TableHead>
                  <TableHead>Cuándo</TableHead>
                  <TableHead className="text-right">Fotos</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.projectCode}</TableCell>
                    <TableCell>{c.week}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(c.actual)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(c.previous)}</TableCell>
                    <TableCell>{c.capturedBy}</TableCell>
                    <TableCell className="whitespace-nowrap">{dateTime.format(new Date(c.capturedAt))}</TableCell>
                    <TableCell className="text-right">{c.photos}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  )
}
