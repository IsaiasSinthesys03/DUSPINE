import Link from "next/link"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { INCIDENT_SOURCE_LABELS } from "@/lib/enum-labels"
import { IncidentStatusBadge, PriorityBadge } from "./badges"
import type { IncidentRow } from "../queries"

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 })

export function formatDate(iso: string) {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

/** Lista de incidencias: tabla desde md y tarjetas en celular (M8 §4.1). */
export function IncidentsList({ rows, showCosts }: { rows: IncidentRow[]; showCosts: boolean }) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No hay incidencias con esos filtros.</p>
  }
  return (
    <>
      <div className="hidden overflow-auto rounded-md border md:block">
        <Table data-testid="incidents-table">
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Título</TableHead>
              <TableHead>Prioridad</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Asignado</TableHead>
              <TableHead>Origen</TableHead>
              {showCosts && <TableHead className="text-right">Costo estimado</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-testid={`incident-row-${r.label}`}>
                <TableCell className="whitespace-nowrap font-semibold">{r.label}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(r.occurredOn)}</TableCell>
                <TableCell>
                  <Link href={`/dashboard/incidencias/${r.id}`} className="font-medium hover:underline">
                    {r.title}
                  </Link>
                </TableCell>
                <TableCell>
                  <PriorityBadge priority={r.priority} />
                </TableCell>
                <TableCell>
                  <IncidentStatusBadge status={r.status} />
                </TableCell>
                <TableCell>{r.assignedName ?? "—"}</TableCell>
                <TableCell>{INCIDENT_SOURCE_LABELS[r.source] ?? r.source}</TableCell>
                {showCosts && (
                  <TableCell className="text-right tabular-nums">{r.estimatedCost === null ? "—" : money.format(r.estimatedCost)}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="grid gap-3 md:hidden" data-testid="incidents-cards">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              href={`/dashboard/incidencias/${r.id}`}
              className="block rounded-lg border bg-card p-4 active:bg-muted"
              data-testid={`incident-card-${r.label}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">
                  {r.label} · {r.title}
                </p>
                <IncidentStatusBadge status={r.status} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <PriorityBadge priority={r.priority} />
                <span>{formatDate(r.occurredOn)}</span>
                <span>· {r.assignedName ?? "Sin asignar"}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
