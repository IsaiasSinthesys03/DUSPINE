"use client"

import { useState } from "react"
import Link from "next/link"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getLabelForIncidentType, getLabelForPriority, getLabelForStatus, INCIDENT_STATUS_LABELS } from "@/lib/enum-labels"
import { cn } from "@/lib/utils"
import type { ProjectDetail } from "../queries"

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 })

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

/** showCosts: solo quien gestiona incidencias ve costos (RF-M8-12). */
export function IncidentsTable({ incidents, showCosts = true }: { incidents: ProjectDetail["incidents"]; showCosts?: boolean }) {
  const [status, setStatus] = useState("")
  const visible = status ? incidents.filter((i) => i.status === status) : incidents

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {visible.length} de {incidents.length} incidencias
        </p>
        <select
          aria-label="Filtrar por estado"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {Object.entries(INCIDENT_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-auto rounded-md border">
        <Table data-testid="incidents-table">
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Folio</TableHead>
              <TableHead className="w-28">Fecha</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Prioridad</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Título</TableHead>
              {showCosts && <TableHead className="text-right">Costo estimado</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={showCosts ? 7 : 6} className="text-center text-sm text-muted-foreground">
                  0 incidencias
                </TableCell>
              </TableRow>
            )}
            {visible.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="tabular-nums">{i.folio}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(i.occurredOn)}</TableCell>
                <TableCell>{getLabelForIncidentType(i.category)}</TableCell>
                <TableCell className={cn(i.priority === "CRITICAL" && "font-semibold text-red-700 dark:text-red-300")}>
                  {getLabelForPriority(i.priority)}
                </TableCell>
                <TableCell>{getLabelForStatus(i.status)}</TableCell>
                <TableCell>
                  <Link href={`/dashboard/incidencias/${i.id}`} className="hover:underline">
                    {i.title}
                  </Link>
                </TableCell>
                {showCosts && <TableCell className="text-right tabular-nums whitespace-nowrap">{i.estimatedCost === null ? '—' : money.format(i.estimatedCost)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
