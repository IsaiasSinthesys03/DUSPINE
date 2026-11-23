import Link from "next/link"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { RiskBadge } from "@/features/riesgo/components/risk-badge"
import { phaseLabel } from "../schemas"
import type { ProjectListRow } from "../queries"

const incidentsText = (r: ProjectListRow) =>
  `${r.openIncidents}${r.criticalOpen ? ` (${r.criticalOpen} ${r.criticalOpen === 1 ? "crítica" : "críticas"})` : ""}`

/** Lista de obras: tabla desde md y tarjetas en celular (M7 §3.1). */
export function ProjectsTable({ rows }: { rows: ProjectListRow[] }) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No hay obras con esos filtros.</p>
  }
  return (
    <>
      <div className="hidden overflow-auto rounded-md border md:block">
        <Table data-testid="projects-table">
          <TableHeader>
            <TableRow>
              <TableHead>Clave</TableHead>
              <TableHead>Obra</TableHead>
              <TableHead>Fase</TableHead>
              <TableHead>Semáforo</TableHead>
              <TableHead className="text-right">Incidencias abiertas</TableHead>
              <TableHead className="text-right">Equipo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-testid={`project-row-${r.code}`} className={r.isActive ? "" : "text-muted-foreground"}>
                <TableCell className="font-semibold">{r.code}</TableCell>
                <TableCell>
                  <Link href={`/dashboard/obras/${r.id}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  {!r.isActive && <span className="ml-2 rounded border px-1.5 py-0.5 text-xs">Inactiva</span>}
                </TableCell>
                <TableCell>{phaseLabel(r.phase)}</TableCell>
                <TableCell>
                  <RiskBadge status={r.status} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{incidentsText(r)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.members}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="grid gap-3 md:hidden" data-testid="projects-cards">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              href={`/dashboard/obras/${r.id}`}
              className="block rounded-lg border bg-card p-4 active:bg-muted"
              data-testid={`project-card-${r.code}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">
                  {r.code} · {r.name}
                </p>
                <RiskBadge status={r.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.phase ? phaseLabel(r.phase) : "Sin fase"} · Incidencias abiertas: {incidentsText(r)} · Equipo: {r.members}
                {!r.isActive && " · Inactiva"}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
