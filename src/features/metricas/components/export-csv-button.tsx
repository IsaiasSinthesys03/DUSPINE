"use client"

import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toCsv, type UsageRow } from "../aggregate"

/** Exporta los registros visibles como CSV UTF-8 con BOM (Excel muestra bien los acentos). */
export function ExportCsvButton({ rows, range }: { rows: UsageRow[]; range: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={rows.length === 0}
      onClick={() => {
        const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `metricas_${range}_${new Date().toISOString().slice(0, 10)}.csv`
        a.click()
        URL.revokeObjectURL(url)
      }}
    >
      <Download className="mr-2 h-4 w-4" aria-hidden="true" />
      Exportar CSV
    </Button>
  )
}
