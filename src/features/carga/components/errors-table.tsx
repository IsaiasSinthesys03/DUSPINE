import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { RowError } from "../parse-csv"

export function ErrorsTable({ errores, firstColumn = "Fila" }: { errores: RowError[]; firstColumn?: string }) {
  return (
    <div className="max-h-64 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">{firstColumn}</TableHead>
            <TableHead className="w-40">Columna</TableHead>
            <TableHead>Motivo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {errores.map((e, i) => (
            <TableRow key={`${e.fila}-${e.columna}-${i}`}>
              <TableCell>{e.fila}</TableCell>
              <TableCell className="font-mono text-xs">{e.columna}</TableCell>
              <TableCell>{e.motivo}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
